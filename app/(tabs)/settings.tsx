import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native"
import {
  useFocusEffect,
  useIsFocused,
  useLocalSearchParams,
  useNavigation,
  useRouter,
} from "expo-router"
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons"
import { useApp } from "@/context/AppContext"
import { useToast } from "@/context/ToastContext"
import { useUpdates } from "@/context/UpdateContext"
import { getCurrentVersion } from "@/services/updates"
import { logoutYazio, getYazioProfile } from "@/services/yazio/client"
import { importFromYazio, subscribeToSyncQueue, syncPendingEntries } from "@/services/yazio/sync"
import { countUnsyncedEntries } from "@/db/diary"
import { toDateKey } from "@/utils/date"
import { exportDiaryCsv, exportDiaryJson } from "@/services/diary"
import { exportWeightCsv } from "@/db/weight"
import { exportWaterCsv } from "@/db/water"
import { clearFoodCache } from "@/db/food-cache"
import { createBackup, restoreBackup } from "@/services/backup"
import { pickBackupFile, saveBackupFile, saveTextFile } from "@/services/backup-files"
import { clearChatMessages } from "@/db/ai-chat"
import {
  AI_PROVIDER_IDS,
  AI_PROVIDER_PRESETS,
  getAiProviderSettings,
  presetFor,
  saveAiApiKey,
} from "@/db/ai-settings"
import { fetchAvailableModels, testProviderConnection } from "@/services/ai/openai-client"
import type { AiProviderId, AiProviderSettings, AppSettings } from "@/types"
import { PageContainer } from "@/components/PageContainer"
import { Plate } from "@/components/Plate"
import { ScreenHeader } from "@/components/ScreenHeader"
import { IconWell } from "@/components/IconWell"
import { InstallAppSection } from "@/components/InstallAppSection"
import { SettingsSection } from "@/components/SettingsSection"
import { NumberStepper } from "@/components/NumberStepper"
import { FoodDatabaseCountryPicker } from "@/components/FoodDatabaseCountryPicker"
import { ThemePicker } from "@/components/ThemePicker"
import { SegmentedControl } from "@/components/SegmentedControl"
import { getTheme } from "@/theme/themes"
import { useLayout } from "@/hooks/useLayout"
import {
  getFoodDatabaseCountryLabel,
  resolveFoodDatabaseCountry,
} from "@/utils/food-database-country"
import { useTheme } from "@/hooks/useTheme"
import { confirmAction } from "@/utils/confirm"
import { formatNumber } from "@/utils/format"
import {
  heightFromCm,
  heightToCm,
  isImperial,
  waterFromMl,
  waterToMl,
  weightFromKg,
  weightToKg,
} from "@/utils/units"
import { computeMacroRatios } from "@/utils/nutrients"
import { routeParam } from "@/utils/route"
import { mixColors } from "@/utils/color"
import { spacing, fonts, borders, radii } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { Card } from "@ui/card"
import { Input, InputField } from "@ui/input"
import { Button, ButtonText } from "@ui/button"
import { Switch } from "@ui/switch"

type IconName = ComponentProps<typeof Feather>["name"]

/** The tab bar emits `tabPress` with preventDefault. The root event map omits it. */
type TabPressNavigation = {
  addListener: (
    type: "tabPress",
    listener: (event: { preventDefault: () => void }) => void,
  ) => () => void
}

function SettingsRow({
  icon,
  title,
  subtitle,
  right,
  onPress,
  danger = false,
  last = false,
  stackOnNarrow = false,
  accessibilityLabel,
}: {
  icon: IconName
  title: string
  subtitle?: string
  right?: ReactNode
  onPress?: () => void
  danger?: boolean
  last?: boolean
  /** Renders `right` under the text instead of beside it on narrow screens. */
  stackOnNarrow?: boolean
  accessibilityLabel?: string
}) {
  const { colors } = useTheme()
  const { width } = useLayout()
  const tint = danger ? colors.danger : colors.primary
  const stacked = stackOnNarrow && width < 480

  const iconBox = <IconWell icon={icon} accent={tint} size={40} plated />
  const titleBox = (
    <Box className="min-w-0 flex-1">
      <Text size="sm" className="" style={{ color: colors.text, fontWeight: "700" }}>
        {title}
      </Text>
      {subtitle ? (
        <Text size="xs" className="mt-0.5 leading-4" style={{ color: colors.textMuted }}>
          {subtitle}
        </Text>
      ) : null}
    </Box>
  )

  const content = stacked ? (
    <>
      <Box className="w-full flex-row items-center gap-3">
        {iconBox}
        {titleBox}
      </Box>
      {right}
    </>
  ) : (
    <>
      {iconBox}
      {titleBox}
      {right}
    </>
  )

  const rowClassName = `${
    stacked ? "flex-col items-stretch gap-3" : "flex-row items-center gap-3"
  } px-4 py-3.5 ${!last ? "border-b border-outline-100" : ""}`

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        className={`${rowClassName} active:bg-background-100`}
      >
        {content}
      </Pressable>
    )
  }

  return <View className={rowClassName}>{content}</View>
}

/** Goal fields show the active unit system. Stored values stay metric. */
function goalWeightText(kg: number, units: string): string {
  return formatNumber(weightFromKg(kg, units), isImperial(units) ? 1 : 2)
}

function goalHeightText(cm: number, units: string): string {
  return formatNumber(heightFromCm(cm, units), isImperial(units) ? 0 : 1)
}

function goalWaterText(ml: number, units: string): string {
  return formatNumber(waterFromMl(ml, units), isImperial(units) ? 1 : 0)
}

function GoalInput({
  icon,
  label,
  value,
  onChange,
  onSubmit,
  step,
  decimals = 0,
  min = 0,
  unit,
  last = false,
  error,
  accent,
  mci,
  restoreOnEmpty = false,
}: {
  /** Feather glyph name, or an MCI name when `mci` is set. */
  icon: IconName | (string & {})
  label: string
  value: string
  onChange: (value: string) => void
  onSubmit?: () => void
  step: number
  decimals?: number
  min?: number
  unit: string
  last?: boolean
  error?: string
  /** Accent color for the icon well (macro rows use the meal accents). */
  accent?: string
  /** Render the glyph from MaterialCommunityIcons instead of Feather. */
  mci?: boolean
  restoreOnEmpty?: boolean
}) {
  const { colors } = useTheme()
  const tint = accent ?? colors.primary

  return (
    <View className={`gap-2 px-4 py-3 ${!last ? "border-b border-outline-100" : ""}`}>
      <View className="flex-row items-center gap-3">
        <Plate>
          <View
            className="h-10 w-10 shrink-0 items-center justify-center rounded-none border"
            style={{
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
              backgroundColor: tint,
            }}
          >
            {mci ? (
              <MaterialCommunityIcons name={icon as never} size={20} color={colors.onPrimary} />
            ) : (
              <Feather name={icon as IconName} size={20} color={colors.onPrimary} />
            )}
          </View>
        </Plate>
        <Text
          size="sm"
          className="min-w-0 flex-1"
          style={{ color: colors.text, fontWeight: "700" }}
        >
          {label}
        </Text>
      </View>

      <NumberStepper
        value={value}
        onChangeText={onChange}
        onSubmit={onSubmit}
        step={step}
        decimals={decimals}
        min={min}
        unit={unit}
        restoreOnEmpty={restoreOnEmpty}
        style={{ flex: 1 }}
        accessibilityLabel={`${label} in ${unit}`}
      />
      {error ? (
        <Text size="xs" bold className="mt-1" style={{ color: colors.danger }}>
          {error}
        </Text>
      ) : null}
    </View>
  )
}

/** Goals-hub subtitle: the three macro icons carry the values, no P/C/F letters. */
function MacroGoalSubtitle({
  settings,
  colors,
}: {
  settings: AppSettings
  colors: ReturnType<typeof useTheme>["colors"]
}) {
  const items = [
    {
      icon: "zap" as const,
      color: colors.breakfast,
      value: `${Math.round(settings.protein_goal)}g`,
    },
    {
      icon: "box" as const,
      color: colors.lunch,
      value: `${Math.round(settings.carbs_goal)}g`,
    },
    {
      icon: "droplet" as const,
      color: colors.dinner,
      value: `${Math.round(settings.fat_goal)}g`,
    },
  ]
  return (
    <View className="mt-0.5 flex-row flex-wrap items-center gap-x-3 gap-y-1">
      {items.map((item) => (
        <View key={item.icon} className="flex-row items-center gap-1">
          <Feather name={item.icon} size={11} color={item.color} />
          <Text size="xs" className="font-tabular" style={{ color: colors.textMuted }}>
            {item.value}
          </Text>
        </View>
      ))}
    </View>
  )
}

const SETTINGS_SECTIONS = [
  {
    id: "goals",
    label: "Goals and nutrition",
    icon: "flag" as const,
    getSubtitleParts: (s: AppSettings) => [
      `${Math.round(s.calorie_goal)} kcal`,
      `${Math.round(s.protein_goal)}g P`,
      `${Math.round(s.carbs_goal)}g C`,
      `${Math.round(s.fat_goal)}g F`,
    ],
  },
  {
    id: "device",
    label: "Device and preferences",
    icon: "sliders" as const,
    getSubtitleParts: (s: AppSettings, country: string) => {
      const pref = s.theme_preference ?? "system"
      const label = pref === "system" ? "System" : (getTheme(pref)?.label ?? pref)
      return [
        `Database: ${getFoodDatabaseCountryLabel(country)}`,
        s.units === "imperial" ? "Units: imperial" : "Units: metric",
        `Theme: ${label}`,
      ]
    },
  },
  {
    id: "data",
    label: "Data and sync",
    icon: "folder" as const,
    getSubtitleParts: (s: AppSettings) => [
      s.yazio_sync_enabled === 1 ? "Local and YAZIO sync" : "Local only",
      "Export and backup",
    ],
  },
  {
    id: "account",
    label: "AI and account",
    icon: "cpu" as const,
    getSubtitleParts: (s: AppSettings) => {
      const provider =
        AI_PROVIDER_PRESETS[s.ai_provider]?.label.replace(/\s*\(.*\)\s*$/, "") ?? "AI"
      return [s.ai_enabled === 1 ? `AI on (${provider})` : "AI off", "Agent API", "Sign out"]
    },
  },
] as const

type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]["id"]

/**
 * Goals tab owns its own form state so typing in one field never re-renders
 * the rest of the settings screen.
 */
function GoalsSettings({
  settings,
  onDirtyChange,
}: {
  settings: AppSettings
  onDirtyChange?: (dirty: boolean) => void
}) {
  const { updateSettings } = useApp()
  const { showError, showSuccess } = useToast()
  const { colors } = useTheme()
  const units = settings.units
  const imperial = isImperial(units)
  const [saving, setSaving] = useState(false)
  const [calorieGoal, setCalorieGoal] = useState(String(Math.round(settings.calorie_goal)))
  const [proteinGoal, setProteinGoal] = useState(String(Math.round(settings.protein_goal)))
  const [carbsGoal, setCarbsGoal] = useState(String(Math.round(settings.carbs_goal)))
  const [fatGoal, setFatGoal] = useState(String(Math.round(settings.fat_goal)))
  const [waterGoal, setWaterGoal] = useState(goalWaterText(settings.water_goal_ml, units))
  const [heightCm, setHeightCm] = useState(goalHeightText(settings.height_cm, units))
  const [targetWeight, setTargetWeight] = useState(goalWeightText(settings.target_weight_kg, units))
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const goalsKey = `${Math.round(settings.calorie_goal)}|${Math.round(settings.protein_goal)}|${Math.round(settings.carbs_goal)}|${Math.round(settings.fat_goal)}|${Math.round(settings.water_goal_ml)}|${settings.height_cm}|${settings.target_weight_kg}|${units}`
  const [syncedGoalsKey, setSyncedGoalsKey] = useState(goalsKey)
  if (goalsKey !== syncedGoalsKey) {
    setSyncedGoalsKey(goalsKey)
    setCalorieGoal(String(Math.round(settings.calorie_goal)))
    setProteinGoal(String(Math.round(settings.protein_goal)))
    setCarbsGoal(String(Math.round(settings.carbs_goal)))
    setFatGoal(String(Math.round(settings.fat_goal)))
    setWaterGoal(goalWaterText(settings.water_goal_ml, units))
    setHeightCm(goalHeightText(settings.height_cm, units))
    setTargetWeight(goalWeightText(settings.target_weight_kg, units))
  }

  const saveGoals = useCallback(async () => {
    if (saving) return
    const values = {
      calorie_goal: Math.round(Number(calorieGoal)),
      protein_goal: Math.round(Number(proteinGoal)),
      carbs_goal: Math.round(Number(carbsGoal)),
      fat_goal: Math.round(Number(fatGoal)),
      water_goal_ml: Math.round(waterToMl(Number(waterGoal), units)),
      height_cm: Math.round(heightToCm(Number(heightCm), units) * 10) / 10,
      target_weight_kg: Math.round(weightToKg(Number(targetWeight), units) * 10) / 10,
    }
    const nextErrors: Record<string, string> = {}
    if (!values.calorie_goal || values.calorie_goal <= 0) {
      nextErrors.calories = "Enter a positive number."
    } else if (values.calorie_goal < 500) {
      nextErrors.calories = "Enter at least 500 kcal."
    }
    if (!values.protein_goal || values.protein_goal <= 0) {
      nextErrors.protein = "Enter a positive number."
    } else if (values.protein_goal < 10) {
      nextErrors.protein = "Enter at least 10 g."
    }
    if (!values.carbs_goal || values.carbs_goal <= 0) {
      nextErrors.carbs = "Enter a positive number."
    } else if (values.carbs_goal < 10) {
      nextErrors.carbs = "Enter at least 10 g."
    }
    if (!values.fat_goal || values.fat_goal <= 0) {
      nextErrors.fat = "Enter a positive number."
    } else if (values.fat_goal < 5) {
      nextErrors.fat = "Enter at least 5 g."
    }
    if (!Number.isFinite(values.water_goal_ml) || values.water_goal_ml < 0) {
      nextErrors.water = "Enter 0 or more."
    }
    if (
      !Number.isFinite(values.height_cm) ||
      values.height_cm < 0 ||
      (values.height_cm > 0 && values.height_cm < 60)
    ) {
      nextErrors.height = imperial
        ? "Enter at least 24 in, or 0 to disable."
        : "Enter at least 60 cm, or 0 to disable."
    }
    if (!Number.isFinite(values.target_weight_kg) || values.target_weight_kg < 0) {
      nextErrors.weight = "Enter 0 or more."
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }
    setFieldErrors({})
    setSaving(true)
    try {
      await updateSettings(values)
      showSuccess("Goals saved.", "Settings")
    } catch (error) {
      showError(error, "Could not save goals.")
    } finally {
      setSaving(false)
    }
  }, [
    calorieGoal,
    carbsGoal,
    fatGoal,
    heightCm,
    proteinGoal,
    saving,
    showError,
    showSuccess,
    targetWeight,
    updateSettings,
    units,
    imperial,
    waterGoal,
  ])

  const p = Number(proteinGoal) || 0
  const c = Number(carbsGoal) || 0
  const f = Number(fatGoal) || 0
  const ratios = computeMacroRatios(p, c, f)
  const pPct = ratios.proteinPct
  const cPct = ratios.carbsPct
  const fPct = ratios.fatPct

  const isDirty =
    String(Math.round(settings.calorie_goal)) !== calorieGoal ||
    String(Math.round(settings.protein_goal)) !== proteinGoal ||
    String(Math.round(settings.carbs_goal)) !== carbsGoal ||
    String(Math.round(settings.fat_goal)) !== fatGoal ||
    goalWaterText(settings.water_goal_ml, units) !== waterGoal ||
    goalHeightText(settings.height_cm, units) !== heightCm ||
    goalWeightText(settings.target_weight_kg, units) !== targetWeight

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const hasFieldErrors = Object.keys(fieldErrors).length > 0

  return (
    <>
      <SettingsSection title="Daily nutrition goals" icon="flag" accent={colors.breakfast}>
        <GoalInput
          icon="fire"
          mci
          label="Calories"
          value={calorieGoal}
          onChange={setCalorieGoal}
          onSubmit={saveGoals}
          step={50}
          min={500}
          unit="kcal"
          restoreOnEmpty
          error={fieldErrors.calories}
        />
        <GoalInput
          icon="zap"
          accent={colors.breakfast}
          label="Protein"
          value={proteinGoal}
          onChange={setProteinGoal}
          onSubmit={saveGoals}
          step={5}
          min={10}
          unit="g"
          restoreOnEmpty
          error={fieldErrors.protein}
        />
        <GoalInput
          icon="box"
          accent={colors.lunch}
          label="Carbs"
          value={carbsGoal}
          onChange={setCarbsGoal}
          onSubmit={saveGoals}
          step={5}
          min={10}
          unit="g"
          restoreOnEmpty
          error={fieldErrors.carbs}
        />
        <GoalInput
          icon="droplet"
          accent={colors.dinner}
          label="Fat"
          value={fatGoal}
          onChange={setFatGoal}
          onSubmit={saveGoals}
          step={5}
          min={5}
          unit="g"
          restoreOnEmpty
          last
          error={fieldErrors.fat}
        />

        <View className="border-t border-outline-100 p-4">
          <View className="mb-2 flex-row items-center justify-between">
            <Text size="xs" className="" style={{ color: colors.textMuted }}>
              Macro ratio
            </Text>
          </View>
          <View
            className="h-4 flex-row overflow-hidden rounded-none border"
            style={{
              backgroundColor: colors.surfaceAlt,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
            }}
          >
            {pPct > 0 ? (
              <View
                style={{
                  flex: pPct,
                  backgroundColor: colors.breakfast,
                  borderRightWidth: cPct > 0 || fPct > 0 ? 1.5 : 0,
                  borderRightColor: colors.border,
                }}
              />
            ) : null}
            {cPct > 0 ? (
              <View
                style={{
                  flex: cPct,
                  backgroundColor: colors.lunch,
                  borderRightWidth: fPct > 0 ? 1.5 : 0,
                  borderRightColor: colors.border,
                }}
              />
            ) : null}
            {fPct > 0 ? (
              <View
                style={{
                  flex: fPct,
                  backgroundColor: colors.dinner,
                }}
              />
            ) : null}
          </View>
          <View className="mt-2 flex-row items-center justify-between text-xs">
            <Text size="xs" bold style={{ color: colors.breakfast }}>
              Protein {pPct}%
            </Text>
            <Text size="xs" bold style={{ color: colors.lunch }}>
              Carbs {cPct}%
            </Text>
            <Text size="xs" bold style={{ color: colors.dinner }}>
              Fat {fPct}%
            </Text>
          </View>
        </View>
      </SettingsSection>

      <SettingsSection
        title="Body and hydration"
        icon="droplet"
        accent={colors.water ?? colors.primary}
      >
        <GoalInput
          icon="droplet"
          label="Water"
          value={waterGoal}
          onChange={setWaterGoal}
          onSubmit={saveGoals}
          step={imperial ? 8 : 250}
          decimals={imperial ? 1 : 0}
          min={0}
          unit={imperial ? "fl oz" : "ml"}
          error={fieldErrors.water}
        />
        <GoalInput
          icon="user"
          label="Height"
          value={heightCm}
          onChange={setHeightCm}
          onSubmit={saveGoals}
          step={1}
          decimals={imperial ? 0 : 1}
          min={0}
          unit={imperial ? "in" : "cm"}
          error={fieldErrors.height}
        />
        <GoalInput
          icon="activity"
          label="Weight"
          value={targetWeight}
          onChange={setTargetWeight}
          onSubmit={saveGoals}
          step={imperial ? 1 : 0.5}
          decimals={1}
          min={0}
          unit={imperial ? "lb" : "kg"}
          last
          error={fieldErrors.weight}
        />
        {isDirty || hasFieldErrors ? (
          <View
            className="gap-2 border-t border-outline-100 p-4"
            style={{
              backgroundColor: colors.surface,
              borderTopWidth: 1.5,
              borderTopColor: colors.border,
            }}
          >
            {hasFieldErrors ? (
              <Text size="sm" bold className="mb-1" style={{ color: colors.danger }}>
                Fix the highlighted fields above.
              </Text>
            ) : null}
            <Button
              size="md"
              plated
              className="rounded-none border bg-primary-500 active:bg-primary-600"
              style={{
                borderWidth: borders.width,
                borderColor: colors.primary,
                borderRadius: radii.none,
              }}
              onPress={saveGoals}
              disabled={saving}
            >
              <ButtonText
                style={{
                  fontFamily: fonts.mono,
                  textTransform: "uppercase",
                  letterSpacing: 0.06,
                  fontWeight: "800",
                  color: colors.onPrimary,
                }}
              >
                {saving ? "Saving…" : "SAVE GOALS"}
              </ButtonText>
            </Button>
          </View>
        ) : null}
      </SettingsSection>
    </>
  )
}

const GoalsSection = memo(GoalsSettings)

function SettingsField({
  icon,
  accent,
  label,
  children,
}: {
  icon?: IconName
  accent?: string
  label: string
  children: ReactNode
}) {
  const { colors } = useTheme()
  const tint = accent ?? colors.primary
  return (
    <View className="border-b border-outline-100 px-4 py-3.5">
      <Box className="mb-2 flex-row items-center gap-2">
        {icon ? (
          <Box
            className="h-6 w-6 items-center justify-center rounded-none border"
            style={{
              backgroundColor: tint,
              borderWidth: borders.width,
              borderColor: colors.border,
            }}
          >
            <Feather name={icon} size={13} color={colors.onPrimary} />
          </Box>
        ) : null}
        <Text
          size="xs"
          className="uppercase tracking-widest"
          style={{
            color: colors.text,
            fontWeight: "700",
            fontFamily: fonts.mono,
            letterSpacing: 0.08,
          }}
        >
          {label}
        </Text>
      </Box>
      {children}
    </View>
  )
}

/** AI settings form. Provider chips, model list and save actions. */
function AiSettingsForm({
  settings,
  onDirtyChange,
}: {
  settings: AppSettings
  onDirtyChange?: (dirty: boolean) => void
}) {
  const router = useRouter()
  const { updateSettings } = useApp()
  const { showError, showSuccess } = useToast()
  const { colors } = useTheme()
  const [aiBaseUrl, setAiBaseUrl] = useState("")
  const [aiModel, setAiModel] = useState("")
  const [aiApiKey, setAiApiKey] = useState("")
  const [aiSystemPrompt, setAiSystemPrompt] = useState("")
  const [aiProvider, setAiProvider] = useState<AiProviderId>("custom")
  const [aiFormLoaded, setAiFormLoaded] = useState(false)
  const [initialAiKey, setInitialAiKey] = useState("")
  const [aiSaving, setAiSaving] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [showApiKey, setShowApiKey] = useState(false)
  const [fetchingModels, setFetchingModels] = useState(false)
  const [fetchedModels, setFetchedModels] = useState<string[]>([])
  const [testingConnection, setTestingConnection] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const provider: AiProviderSettings = await getAiProviderSettings()
        if (cancelled) return
        setAiBaseUrl(provider.base_url)
        setAiModel(provider.model)
        setAiSystemPrompt(provider.system_prompt)
        setAiProvider(provider.provider)
        setInitialAiKey(
          `${provider.provider}|${provider.base_url}|${provider.model}|${provider.system_prompt}`,
        )
        setAiFormLoaded(true)
      } catch {
        if (!cancelled) setAiFormLoaded(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const isAiDirty =
    aiFormLoaded &&
    !aiSaving &&
    (`${aiProvider}|${aiBaseUrl}|${aiModel}|${aiSystemPrompt}` !== initialAiKey ||
      aiApiKey.trim() !== "")

  useEffect(() => {
    onDirtyChange?.(isAiDirty)
  }, [isAiDirty, onDirtyChange])

  const aiSettingsForTest = (apiKey: string): AiProviderSettings => ({
    enabled: true,
    provider: aiProvider,
    base_url: aiBaseUrl.trim() || presetFor(aiProvider).base_url,
    api_key: apiKey,
    model: aiModel.trim() || presetFor(aiProvider).model,
    system_prompt: aiSystemPrompt,
  })

  // The saved key is never echoed into the form, so fetch and test fall back
  // to the stored key instead of forcing the user to re-paste it after every
  // save or base/model edit.
  const resolveApiKey = async (): Promise<string> => {
    if (aiApiKey.trim()) return aiApiKey.trim()
    try {
      return (await getAiProviderSettings()).api_key.trim()
    } catch {
      return ""
    }
  }

  const selectAiProvider = (provider: AiProviderId) => {
    if (provider === aiProvider) return
    const apply = () => {
      setAiProvider(provider)
      setAiBaseUrl(AI_PROVIDER_PRESETS[provider].base_url)
      setAiModel(AI_PROVIDER_PRESETS[provider].model)
      setFetchedModels([])
      setTestResult(null)
    }
    // Switching presets overwrites custom base/model edits, so confirm first
    // when the form already holds unsaved work.
    if (isAiDirty) {
      confirmAction({
        title: "Switch provider?",
        message: "Switching presets replaces the base URL and model. Unsaved edits will be lost.",
        confirmLabel: "Switch",
        onConfirm: apply,
      })
      return
    }
    apply()
  }

  const fetchAiModels = async () => {
    const key = await resolveApiKey()
    if (!key && aiProvider !== "ollama") {
      setAiError("Add an API key first, then fetch the model list.")
      return
    }
    setAiError(null)
    setFetchingModels(true)
    try {
      const models = await fetchAvailableModels(aiSettingsForTest(key))
      setFetchedModels(models)
      if (models.length === 0) {
        setAiError("No models returned. The endpoint may not expose a model list.")
      }
    } catch {
      setAiError("Could not fetch models from this endpoint.")
    } finally {
      setFetchingModels(false)
    }
  }

  const testAiConnection = async () => {
    setAiError(null)
    setTestResult(null)
    setTestingConnection(true)
    try {
      setTestResult(await testProviderConnection(aiSettingsForTest(await resolveApiKey())))
    } finally {
      setTestingConnection(false)
    }
  }

  const saveAiSettings = useCallback(async () => {
    if (!aiBaseUrl.trim()) {
      setAiError("Base URL is required (for example https://api.openai.com/v1).")
      return
    }
    if (!/^https?:\/\/.+/i.test(aiBaseUrl.trim())) {
      setAiError("Base URL must start with http:// or https://.")
      return
    }
    if (!aiModel.trim()) {
      setAiError("Model name is required (for example gpt-4o-mini).")
      return
    }
    setAiError(null)
    setAiSaving(true)
    try {
      await Promise.all([
        updateSettings({
          ai_provider: aiProvider,
          ai_base_url: aiBaseUrl.trim(),
          ai_model: aiModel.trim(),
          ai_system_prompt: aiSystemPrompt.trim(),
        }),
        saveAiApiKey(aiApiKey),
      ])
      setInitialAiKey(`${aiProvider}|${aiBaseUrl}|${aiModel}|${aiSystemPrompt}`)
      setAiApiKey("")
      setTestResult(null)
      showSuccess("AI settings saved.", "Settings")
    } catch (error) {
      showError(error, "Could not save AI settings.")
    } finally {
      setAiSaving(false)
    }
  }, [
    aiApiKey,
    aiBaseUrl,
    aiModel,
    aiProvider,
    aiSystemPrompt,
    showError,
    showSuccess,
    updateSettings,
  ])

  if (!aiFormLoaded) {
    return (
      <View className="items-center border-t border-outline-100 py-10">
        <ActivityIndicator color={colors.primary} />
      </View>
    )
  }

  return (
    <View className="border-t border-outline-100">
      <SettingsField label="Provider preset" icon="sliders" accent={colors.primary}>
        <Box className="flex-row flex-wrap gap-2">
          {AI_PROVIDER_IDS.map((provider) => {
            const selected = provider === aiProvider
            const providerColors: Record<string, string> = {
              openai: colors.lunch,
              ollama: colors.warning,
              opencode: colors.breakfast,
              openrouter: colors.dinner,
              custom: colors.primary,
            }
            const tint = providerColors[provider] ?? colors.primary
            return (
              <Pressable
                key={provider}
                onPress={() => selectAiProvider(provider)}
                accessibilityRole="button"
                accessibilityLabel={`AI provider ${provider}`}
                accessibilityState={{ selected }}
                className="cursor-pointer flex-row items-center gap-1.5 rounded-none border px-3 py-2"
                style={{
                  borderWidth: borders.width,
                  borderColor: selected ? tint : colors.border,
                  backgroundColor: selected ? `${tint}20` : colors.surface,
                  borderRadius: radii.none,
                }}
              >
                <Box
                  className="h-2 w-2 rounded-none"
                  style={{ backgroundColor: selected ? tint : colors.textMuted }}
                />
                <Text
                  size="xs"
                  bold
                  style={{
                    color: selected ? tint : colors.text,
                    fontFamily: fonts.mono,
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                  }}
                >
                  {AI_PROVIDER_PRESETS[provider].label}
                </Text>
              </Pressable>
            )
          })}
        </Box>
      </SettingsField>

      <SettingsField label="Base endpoint URL" icon="globe" accent={colors.lunch}>
        <Input
          size="md"
          className="rounded-none border"
          style={{ backgroundColor: colors.surface }}
        >
          <InputField
            value={aiBaseUrl}
            onChangeText={setAiBaseUrl}
            placeholder={AI_PROVIDER_PRESETS[aiProvider].base_url}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            accessibilityLabel="AI base URL"
            style={{ fontFamily: fonts.mono }}
          />
        </Input>
      </SettingsField>

      <SettingsField label="API key" icon="key" accent={colors.warning}>
        <View className="flex-row items-center gap-2">
          <Input
            size="md"
            className="flex-1 rounded-none border"
            style={{ backgroundColor: colors.surface }}
          >
            <InputField
              value={aiApiKey}
              onChangeText={setAiApiKey}
              placeholder={aiProvider === "ollama" ? "Not required" : "sk-…"}
              secureTextEntry={!showApiKey}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              accessibilityLabel="AI API key"
              style={{ fontFamily: fonts.mono }}
            />
          </Input>
          <Pressable
            onPress={() => setShowApiKey((s) => !s)}
            className="h-11 items-center justify-center rounded-none border px-3"
            style={{
              backgroundColor: colors.surfaceAlt,
              borderColor: colors.border,
              borderWidth: borders.width,
              borderRadius: radii.none,
            }}
            accessibilityRole="button"
            accessibilityLabel={showApiKey ? "Hide key" : "Show key"}
          >
            <Text
              size="xs"
              bold
              style={{
                color: colors.text,
                fontFamily: fonts.mono,
                textTransform: "uppercase",
                letterSpacing: 0.4,
              }}
            >
              {showApiKey ? "Hide" : "Show"}
            </Text>
          </Pressable>
        </View>
      </SettingsField>

      <SettingsField label="Model" icon="cpu" accent={colors.breakfast}>
        <View className="flex-row items-center gap-2">
          <Input
            size="md"
            className="flex-1 rounded-none border"
            style={{ backgroundColor: colors.surface }}
          >
            <InputField
              value={aiModel}
              onChangeText={setAiModel}
              placeholder={AI_PROVIDER_PRESETS[aiProvider].model}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => void saveAiSettings()}
              accessibilityLabel="AI model name"
              style={{ fontFamily: fonts.mono }}
            />
          </Input>
          <Pressable
            onPress={() => void fetchAiModels()}
            disabled={fetchingModels}
            className="h-11 flex-row items-center gap-1.5 rounded-none border px-3"
            style={{
              backgroundColor: `${colors.breakfast}18`,
              borderColor: colors.breakfast,
              borderWidth: borders.width,
              borderRadius: radii.none,
              opacity: fetchingModels ? 0.6 : 1,
            }}
            accessibilityRole="button"
            accessibilityLabel="Fetch model list"
          >
            <Feather name="download" size={13} color={colors.breakfast} />
            <Text
              size="xs"
              bold
              style={{
                color: colors.breakfast,
                fontFamily: fonts.mono,
                textTransform: "uppercase",
                letterSpacing: 0.4,
              }}
            >
              {fetchingModels ? "Fetching…" : "Fetch"}
            </Text>
          </Pressable>
        </View>

        {fetchedModels.length > 0 ? (
          <Box className="mt-2.5 gap-2">
            <Text
              size="xs"
              className="font-mono uppercase tracking-widest"
              style={{ color: colors.textMuted, fontFamily: fonts.mono, letterSpacing: 0.06 }}
            >
              {fetchedModels.length} models available. Tap to select
              {fetchedModels.length > 60 ? " (showing first 60)" : ""}
            </Text>
            <Box className="flex-row flex-wrap gap-1.5">
              {fetchedModels.slice(0, 60).map((model) => (
                <Pressable
                  key={model}
                  onPress={() => setAiModel(model)}
                  className="rounded-none border px-2.5 py-1.5"
                  style={{
                    borderWidth: borders.width,
                    borderColor: aiModel === model ? colors.primary : colors.border,
                    backgroundColor: aiModel === model ? `${colors.primary}20` : colors.surfaceAlt,
                    borderRadius: radii.none,
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Select model ${model}`}
                >
                  <Text
                    size="xs"
                    bold={aiModel === model}
                    style={{
                      color: aiModel === model ? colors.primary : colors.text,
                      fontFamily: fonts.mono,
                    }}
                  >
                    {model}
                  </Text>
                </Pressable>
              ))}
            </Box>
          </Box>
        ) : null}
      </SettingsField>

      <SettingsField label="System prompt" icon="terminal" accent={colors.dinner}>
        <Input
          size="md"
          className="h-24 rounded-none border p-2"
          style={{ backgroundColor: colors.surface }}
        >
          <InputField
            value={aiSystemPrompt}
            onChangeText={setAiSystemPrompt}
            placeholder="Custom assistant instructions…"
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            accessibilityLabel="Custom AI system prompt"
            style={{ fontFamily: fonts.mono, fontSize: 14 }}
          />
        </Input>
      </SettingsField>

      {aiError ? (
        <View
          className="mx-4 my-2 border p-3"
          style={{
            borderColor: colors.danger,
            backgroundColor: `${colors.danger}18`,
            borderWidth: borders.width,
            borderRadius: radii.none,
          }}
        >
          <Box className="flex-row items-center gap-2">
            <Feather name="alert-triangle" size={16} color={colors.danger} />
            <Text
              size="xs"
              bold
              style={{
                color: colors.danger,
                fontFamily: fonts.mono,
                letterSpacing: 0.04,
              }}
            >
              {aiError}
            </Text>
          </Box>
        </View>
      ) : null}

      {testResult ? (
        <View
          className="mx-4 my-2 border p-3.5"
          style={{
            borderColor: testResult.ok ? colors.primary : colors.danger,
            backgroundColor: testResult.ok ? `${colors.primary}18` : `${colors.danger}18`,
            borderWidth: borders.width,
            borderRadius: radii.none,
          }}
        >
          <Box className="flex-row items-center gap-2">
            <Feather
              name={testResult.ok ? "check-circle" : "x-circle"}
              size={18}
              color={testResult.ok ? colors.primary : colors.danger}
            />
            <Box className="flex-1">
              <Text
                size="xs"
                bold
                className="uppercase tracking-widest"
                style={{
                  color: testResult.ok ? colors.primary : colors.danger,
                  fontFamily: fonts.mono,
                  letterSpacing: 0.08,
                }}
              >
                {testResult.ok ? "AI Connection: Verified" : "AI Connection: Failed"}
              </Text>
              <Text
                size="xs"
                className="mt-0.5"
                style={{
                  color: colors.text,
                  fontFamily: fonts.mono,
                }}
              >
                {testResult.message}
              </Text>
            </Box>
          </Box>
        </View>
      ) : null}

      <View className="gap-3 p-4">
        {/* Test button. Distinct style and padding. */}
        <Pressable
          onPress={() => void testAiConnection()}
          disabled={testingConnection}
          className="w-full flex-row items-center justify-center gap-2.5 rounded-none border px-4 py-3.5 active:bg-background-100"
          style={{
            backgroundColor: `${colors.primary}20`,
            borderColor: colors.primary,
            borderWidth: borders.width,
            borderRadius: radii.none,
            opacity: testingConnection ? 0.6 : 1,
          }}
          accessibilityRole="button"
          accessibilityLabel="Test AI connection"
        >
          <Feather name="activity" size={16} color={colors.primary} />
          <Text
            size="sm"
            bold
            style={{
              color: colors.primary,
              fontFamily: fonts.mono,
              textTransform: "uppercase",
              letterSpacing: 0.08,
            }}
          >
            {testingConnection ? "Testing AI…" : "Test connection"}
          </Text>
        </Pressable>

        <Box className="flex-row gap-2">
          <Pressable
            onPress={() => router.push("/(tabs)/ai")}
            className="flex-1 flex-row items-center justify-center gap-2 rounded-none border px-3 py-3 active:bg-background-100"
            style={{
              backgroundColor: `${colors.lunch}18`,
              borderColor: colors.lunch,
              borderWidth: borders.width,
              borderRadius: radii.none,
            }}
            accessibilityRole="button"
            accessibilityLabel="Open AI chat"
          >
            <Feather name="message-square" size={14} color={colors.lunch} />
            <Text
              size="xs"
              bold
              style={{
                color: colors.lunch,
                fontFamily: fonts.mono,
                textTransform: "uppercase",
                letterSpacing: 0.06,
              }}
            >
              Open AI Chat
            </Text>
          </Pressable>
          <Pressable
            onPress={() =>
              confirmAction({
                title: "Clear chat history?",
                message: "Removes the saved AI conversation from this device.",
                confirmLabel: "Clear",
                onConfirm: async () => {
                  try {
                    await clearChatMessages()
                    showSuccess("Chat history cleared.", "Done")
                  } catch (error) {
                    showError(error, "Could not clear chat history.")
                  }
                },
              })
            }
            className="flex-1 flex-row items-center justify-center gap-2 rounded-none border px-3 py-3 active:bg-background-100"
            style={{
              backgroundColor: `${colors.danger}18`,
              borderColor: colors.danger,
              borderWidth: borders.width,
              borderRadius: radii.none,
            }}
            accessibilityRole="button"
            accessibilityLabel="Clear chat history"
          >
            <Feather name="trash-2" size={14} color={colors.danger} />
            <Text
              size="xs"
              bold
              style={{
                color: colors.danger,
                fontFamily: fonts.mono,
                textTransform: "uppercase",
                letterSpacing: 0.06,
              }}
            >
              Clear History
            </Text>
          </Pressable>
        </Box>

        <Button
          size="lg"
          plated
          className="mt-1 rounded-none border bg-primary-500 py-3.5 active:bg-primary-600"
          style={{
            borderWidth: borders.width,
            borderColor: colors.primary,
            borderRadius: radii.none,
          }}
          onPress={saveAiSettings}
          disabled={aiSaving}
        >
          <ButtonText
            style={{
              fontFamily: fonts.mono,
              textTransform: "uppercase",
              letterSpacing: 0.08,
              fontWeight: "800",
              color: colors.onPrimary,
            }}
          >
            {aiSaving ? "SAVING AI SETTINGS…" : "SAVE AI SETTINGS"}
          </ButtonText>
        </Button>
      </View>
    </View>
  )
}

export default function SettingsScreen() {
  const router = useRouter()
  const { settings, authenticated } = useApp()
  const { colors } = useTheme()
  const { isWide } = useLayout()
  const scrollRef = useRef<ScrollView>(null)
  const [profileCountry, setProfileCountry] = useState<string | null>(null)
  const [activeSection, setActiveSection] = useState<SettingsSectionId | null>(null)
  // Dirty flags only gate navigation, so they live in refs: the first
  // keystroke in a form must not re-render the whole settings tree.
  const goalsDirtyRef = useRef(false)
  const aiDirtyRef = useRef(false)
  const hasUnsaved = useCallback(() => goalsDirtyRef.current || aiDirtyRef.current, [])
  const handleGoalsDirty = useCallback((dirty: boolean) => {
    goalsDirtyRef.current = dirty
  }, [])
  const handleAiDirty = useCallback((dirty: boolean) => {
    aiDirtyRef.current = dirty
  }, [])
  const isFocused = useIsFocused()
  const navigation = useNavigation() as unknown as TabPressNavigation
  const searchParams = useLocalSearchParams<{ section?: string }>()
  const sectionParam = (routeParam(searchParams.section) ?? null) as SettingsSectionId | null
  const validParam =
    sectionParam && SETTINGS_SECTIONS.some((s) => s.id === sectionParam) ? sectionParam : null
  const effectiveSectionId =
    activeSection ?? validParam ?? (isWide ? SETTINGS_SECTIONS[0].id : null)

  useEffect(() => {
    if (validParam && validParam !== activeSection) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- deep link sync
      setActiveSection(validParam)
      scrollRef.current?.scrollTo({ y: 0, animated: false })
    } else if (!validParam && activeSection !== null) {
      // Tab press clears the query param so we must clear the local drilldown state
      // too - otherwise the old section survives tab switches because the screen
      // stays mounted.
      setActiveSection(null)
    }
  }, [validParam, activeSection])

  const openSection = useCallback(
    (id: SettingsSectionId) => {
      if (hasUnsaved() && id !== activeSection) {
        confirmAction({
          title: "Discard changes?",
          message: "This section has unsaved edits. Discard them and continue?",
          confirmLabel: "Discard",
          onConfirm: () => {
            goalsDirtyRef.current = false
            aiDirtyRef.current = false
            setActiveSection(id)
            scrollRef.current?.scrollTo({ y: 0, animated: false })
            router.setParams({ section: id } as never)
          },
        })
        return
      }
      setActiveSection(id)
      scrollRef.current?.scrollTo({ y: 0, animated: false })
      router.setParams({ section: id } as never)
    },
    [router, hasUnsaved, activeSection],
  )

  // One shared pop-to-hub for the header button, hardware Back and a tab press.
  // On wide the hub cards are not used, so back stays on the first tab.
  const popToHub = useCallback(() => {
    goalsDirtyRef.current = false
    aiDirtyRef.current = false
    if (isWide) {
      const first = SETTINGS_SECTIONS[0].id
      setActiveSection(first)
      scrollRef.current?.scrollTo({ y: 0, animated: false })
      router.setParams({ section: first } as never)
      return
    }
    setActiveSection(null)
    scrollRef.current?.scrollTo({ y: 0, animated: false })
    router.setParams({ section: undefined } as never)
  }, [router, isWide])

  // Confirm goals and AI edits first. An edge swipe must not discard unsaved
  // text.
  const backToHub = useCallback(() => {
    if (hasUnsaved()) {
      confirmAction({
        title: "Discard changes?",
        message: "This section has unsaved edits. Discard them and go back?",
        confirmLabel: "Discard",
        onConfirm: popToHub,
      })
      return
    }
    popToHub()
  }, [hasUnsaved, popToHub])

  // A tab press normally lands on the hub, which would throw away typed edits.
  // Intercept while a section is dirty: return to the form untouched when the
  // press comes from another tab, and ask before discarding when Settings is
  // already visible. On wide the hub does not exist, so keep the section.
  useEffect(() => {
    const unsubscribe = navigation.addListener("tabPress", (event) => {
      if (!hasUnsaved() || activeSection === null) return
      event.preventDefault()
      if (!isFocused) {
        router.navigate({
          pathname: "/(tabs)/settings",
          params: { section: activeSection },
        })
        return
      }
      if (isWide) {
        scrollRef.current?.scrollTo({ y: 0, animated: false })
        return
      }
      confirmAction({
        title: "Discard changes?",
        message: "This section has unsaved edits. Discard them and go back?",
        confirmLabel: "Discard",
        onConfirm: popToHub,
      })
    })
    return unsubscribe
  }, [navigation, hasUnsaved, activeSection, isFocused, isWide, router, popToHub])

  // The drilldown lives in component state, invisible to the navigation
  // stack. Without this handler, system Back from any subsection exits the
  // whole app on Android. Scope it to focus: tabs stay mounted, so an
  // unscoped listener would also swallow Back while another tab or a modal
  // is on top. On wide there is no hub, so Back leaves Settings for Today.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "web" || isWide || effectiveSectionId === null) return
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        backToHub()
        return true
      })
      return () => sub.remove()
    }, [effectiveSectionId, backToHub, isWide]),
  )

  useEffect(() => {
    // The profile lookup only makes sense signed in; signed-out mounts were
    // firing a doomed network call on every open.
    if (!authenticated) return
    let cancelled = false
    ;(async () => {
      try {
        const profile = await getYazioProfile()
        if (!cancelled) {
          setProfileCountry(profile?.food_database_country ?? null)
        }
      } catch {
        if (!cancelled) setProfileCountry(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authenticated])

  const effectiveCountry = resolveFoodDatabaseCountry(
    settings.food_database_country,
    profileCountry,
  )

  const currentSection = SETTINGS_SECTIONS.find((s) => s.id === effectiveSectionId)

  return (
    <KeyboardAvoidingView
      className="flex-1"
      style={{ backgroundColor: colors.background }}
      behavior={
        Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined
      }
      keyboardVerticalOffset={0}
    >
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerClassName="pb-36"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        <PageContainer
          variant={isWide ? "wide" : "default"}
          grow={false}
          contentStyle={{ padding: spacing.lg }}
        >
          {effectiveSectionId === null ? (
            /* ========================================================== */
            /* 1. MASTER SETTINGS HUB OVERVIEW                            */
            /* ========================================================== */
            <>
              <ScreenHeader
                icon="sliders"
                accent={colors.warning}
                title="Settings"
                style={{ marginBottom: 20 }}
              />

              <Plate>
                <Card
                  variant="elevated"
                  className="overflow-hidden rounded-none border p-0"
                  style={{
                    borderWidth: borders.width,
                    borderColor: colors.border,
                    borderRadius: radii.none,
                    elevation: 0,
                  }}
                >
                  {SETTINGS_SECTIONS.map((section, index) => {
                    const isLast = index === SETTINGS_SECTIONS.length - 1
                    return (
                      <Pressable
                        key={section.id}
                        onPress={() => openSection(section.id)}
                        className={`flex-row items-center gap-3.5 px-4 py-4 active:bg-background-100 ${
                          !isLast ? "border-b border-outline-100" : ""
                        }`}
                        accessibilityRole="button"
                        hitSlop={12}
                      >
                        <IconWell
                          icon={section.icon}
                          accent={
                            section.id === "goals"
                              ? colors.breakfast
                              : section.id === "device"
                                ? (colors.weight ?? colors.primary)
                                : section.id === "data"
                                  ? colors.warning
                                  : colors.dinner
                          }
                          size={44}
                          plated
                        />
                        <Box className="min-w-0 flex-1">
                          <Text
                            size="md"
                            className=""
                            style={{ color: colors.text, fontWeight: "700" }}
                          >
                            {section.label}
                          </Text>
                          {section.id === "goals" ? (
                            <MacroGoalSubtitle settings={settings} colors={colors} />
                          ) : (
                            <Box className="mt-0.5 flex-col gap-y-0.5">
                              {section.getSubtitleParts(settings, effectiveCountry).map((part) => (
                                <Text key={part} size="xs" style={{ color: colors.textMuted }}>
                                  {part}
                                </Text>
                              ))}
                            </Box>
                          )}
                        </Box>
                        <Feather name="chevron-right" size={18} color={colors.textMuted} />
                      </Pressable>
                    )
                  })}
                </Card>
              </Plate>
            </>
          ) : (
            /* ========================================================== */
            /* 2. SECTION DRILLDOWN VIEW                                  */
            /* ========================================================== */
            <>
              <Box className="mb-3 flex-row items-center gap-3 pt-1">
                {!isWide ? (
                  <Plate>
                    <Pressable
                      onPress={backToHub}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Back to all settings"
                      className="h-11 w-11 shrink-0 items-center justify-center rounded-none border active:bg-background-100"
                      style={{
                        borderWidth: borders.width,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                      }}
                    >
                      <Feather name="arrow-left" size={20} color={colors.text} />
                    </Pressable>
                  </Plate>
                ) : null}
                {currentSection ? (
                  <IconWell
                    icon={currentSection.icon}
                    accent={
                      currentSection.id === "goals"
                        ? colors.breakfast
                        : currentSection.id === "device"
                          ? (colors.weight ?? colors.primary)
                          : currentSection.id === "data"
                            ? colors.warning
                            : colors.dinner
                    }
                    size={40}
                    plated
                  />
                ) : null}
                <Text
                  size="2xl"
                  numberOfLines={2}
                  className="min-w-0 flex-1"
                  style={{
                    color: colors.textOnBackground,
                    fontFamily: fonts.mono,
                    fontWeight: "700",
                    fontSize: 20,
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                  }}
                >
                  {currentSection?.label}
                </Text>
              </Box>

              {isWide ? (
                <View
                  style={
                    {
                      display: "flex",
                      flexDirection: "row",
                      flexWrap: "wrap",
                      gap: 8,
                      marginBottom: 20,
                      paddingBottom: 16,
                      borderBottomWidth: 1.5,
                      borderBottomColor: colors.border,
                    } as never
                  }
                >
                  {SETTINGS_SECTIONS.map((s) => {
                    const active = s.id === effectiveSectionId
                    return (
                      <Plate key={s.id} style={{ flexShrink: 0 }}>
                        <Pressable
                          onPress={() => openSection(s.id)}
                          accessibilityRole="button"
                          accessibilityLabel={s.label}
                          accessibilityState={{ selected: active }}
                          hitSlop={12}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderWidth: borders.width,
                            borderColor: active ? colors.primary : colors.border,
                            backgroundColor: active ? colors.primary : colors.surface,
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <Feather
                            name={s.icon}
                            size={14}
                            color={active ? colors.onPrimary : colors.textMuted}
                          />
                          <Text
                            size="xs"
                            style={{
                              fontWeight: "700",
                              color: active ? colors.onPrimary : colors.text,
                              fontFamily: fonts.mono,
                              textTransform: "uppercase",
                              letterSpacing: 0.06,
                            }}
                          >
                            {s.label}
                          </Text>
                        </Pressable>
                      </Plate>
                    )
                  })}
                </View>
              ) : null}

              {/* Goals and Nutrition */}
              {effectiveSectionId === "goals" ? (
                <GoalsSection settings={settings} onDirtyChange={handleGoalsDirty} />
              ) : null}

              {/* Device and Preferences */}
              {effectiveSectionId === "device" ? (
                <DeviceSettings profileCountry={profileCountry} />
              ) : null}

              {/* YAZIO sync and local data, both under Data and Sync */}
              {effectiveSectionId === "data" ? <DataSettings /> : null}

              {/* Account and About, includes AI config, previously its own tile */}
              {effectiveSectionId === "account" ? (
                <AccountSettings onDirtyChange={handleAiDirty} />
              ) : null}
            </>
          )}
        </PageContainer>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

/**
 * One settings section per component. Each keeps its own transient state
 * (picker open, sync count, expanded panel) so opening a picker, a keyboard,
 * or the update checker only re-renders that section instead of the whole
 * settings tree.
 */

const DeviceSettings = memo(function DeviceSettings({
  profileCountry,
}: {
  profileCountry: string | null
}) {
  const { settings, updateSettings } = useApp()
  const { showError } = useToast()
  const { colors } = useTheme()
  const { checking, checkForUpdates } = useUpdates()
  const [countryPickerOpen, setCountryPickerOpen] = useState(false)
  const [themePickerOpen, setThemePickerOpen] = useState(false)

  const effectiveCountry = resolveFoodDatabaseCountry(
    settings.food_database_country,
    profileCountry,
  )
  const countryUsesProfileDefault = !settings.food_database_country?.trim()

  return (
    <>
      <SettingsSection title="Preferences" icon="sliders" accent={colors.weight ?? colors.primary}>
        <SettingsRow
          icon="globe"
          title="Food database country"
          subtitle={
            countryUsesProfileDefault && profileCountry
              ? `Using your YAZIO profile (${getFoodDatabaseCountryLabel(profileCountry)}) until you pick one`
              : getFoodDatabaseCountryLabel(effectiveCountry)
          }
          onPress={() => setCountryPickerOpen(true)}
          accessibilityLabel="Change food database country"
          right={<Feather name="chevron-right" size={20} color={colors.textMuted} />}
        />
        <SettingsRow
          icon="activity"
          title="Units"
          stackOnNarrow
          right={
            <SegmentedControl
              value={settings.units === "imperial" ? "imperial" : "metric"}
              options={[
                { value: "metric", label: "Metric" },
                { value: "imperial", label: "Imperial" },
              ]}
              onChange={async (units) => {
                try {
                  await updateSettings({ units })
                } catch (error) {
                  showError(error, "Could not update units.")
                }
              }}
            />
          }
        />
        <SettingsRow
          icon="sun"
          title="Theme"
          subtitle={(() => {
            const pref = settings.theme_preference ?? "system"
            if (pref === "system") return "Follow your device setting"
            const def = getTheme(pref)
            return def ? `${def.label} (${def.group})` : pref
          })()}
          last
          stackOnNarrow
          right={
            <Pressable
              onPress={() => setThemePickerOpen(true)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderWidth: borders.width,
                borderColor: colors.border,
                backgroundColor: colors.surfaceAlt,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: radii.none,
              }}
              accessibilityRole="button"
              accessibilityLabel="Choose theme"
            >
              <View
                style={{
                  width: 14,
                  height: 14,
                  backgroundColor: colors.primary,
                  borderWidth: borders.widthThin,
                  borderColor: colors.border,
                }}
              />
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "700",
                  color: colors.text,
                  fontFamily: fonts.mono,
                  textTransform: "uppercase",
                  letterSpacing: 0.04,
                }}
              >
                {(() => {
                  const pref = settings.theme_preference ?? "system"
                  if (pref === "system") return "System"
                  return getTheme(pref)?.label ?? pref
                })()}
              </Text>
              <Feather name="chevron-down" size={12} color={colors.textMuted} />
            </Pressable>
          }
        />
      </SettingsSection>

      <InstallAppSection />

      <SettingsSection title="Updates" icon="download-cloud" accent={colors.primary}>
        <SettingsRow
          icon="download-cloud"
          title="Check for updates"
          subtitle="On startup"
          right={
            <Switch
              value={settings.update_check_enabled === 1}
              accessibilityLabel="Check for updates on startup"
              onValueChange={async (v) => {
                try {
                  await updateSettings({ update_check_enabled: v ? 1 : 0 })
                } catch (error) {
                  showError(error, "Could not update the update check.")
                }
              }}
            />
          }
        />
        <SettingsRow
          icon="refresh-cw"
          title={checking ? "Checking…" : "Check now"}
          subtitle={`v${getCurrentVersion()}`}
          last
          onPress={() => void checkForUpdates({ manual: true })}
          accessibilityLabel="Check for updates now"
        />
      </SettingsSection>

      <FoodDatabaseCountryPicker
        visible={countryPickerOpen}
        selectedCode={effectiveCountry}
        onClose={() => setCountryPickerOpen(false)}
        onSelect={async (code) => {
          try {
            await updateSettings({ food_database_country: code })
          } catch (error) {
            showError(error, "Could not save food database country.")
          }
        }}
      />
      <ThemePicker
        visible={themePickerOpen}
        selected={settings.theme_preference ?? "system"}
        onClose={() => setThemePickerOpen(false)}
        onSelect={async (value) => {
          try {
            await updateSettings({ theme_preference: value })
          } catch (error) {
            showError(error, "Could not update theme.")
          }
        }}
      />
    </>
  )
})

const DataSettings = memo(function DataSettings() {
  const { settings, authenticated, updateSettings, refreshSettings, refreshAuth } = useApp()
  const { showSuccess, showError, showWarning } = useToast()
  const { colors } = useTheme()
  const [pendingSync, setPendingSync] = useState<number | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [importing, setImporting] = useState(false)

  const refreshPendingSync = useCallback(async () => {
    try {
      setPendingSync(await countUnsyncedEntries())
    } catch {
      setPendingSync(null)
    }
  }, [])

  // Only the data section needs the queue count, so the query and its
  // subscription start when the section opens instead of on every settings
  // visit.
  useFocusEffect(
    useCallback(() => {
      void refreshPendingSync()
    }, [refreshPendingSync]),
  )

  // A background push can finish while this section is open, for example after
  // logging an entry. Refresh the queue count instead of polling.
  useEffect(() => subscribeToSyncQueue(() => void refreshPendingSync()), [refreshPendingSync])

  const handleExport = async (format: "json" | "csv") => {
    try {
      const content = format === "json" ? await exportDiaryJson() : await exportDiaryCsv()
      const fileName = `dietinator-diary-${toDateKey()}.${format}`
      await saveTextFile({
        fileName,
        content,
        mimeType: format === "json" ? "application/json" : "text/csv",
        dialogTitle: "Export diary",
      })
      showSuccess(`Exported ${fileName}.`, "Diary export")
    } catch (error) {
      showError(error, "Could not export diary.")
    }
  }

  const handleHealthExport = async (kind: "weight" | "water") => {
    try {
      const content = kind === "weight" ? await exportWeightCsv() : await exportWaterCsv()
      const fileName = `dietinator-${kind}-${toDateKey()}.csv`
      await saveTextFile({
        fileName,
        content,
        mimeType: "text/csv",
        dialogTitle: kind === "weight" ? "Export weight" : "Export water",
      })
      showSuccess(`Exported ${fileName}.`, kind === "weight" ? "Weight export" : "Water export")
    } catch (error) {
      showError(error, kind === "weight" ? "Could not export weight." : "Could not export water.")
    }
  }

  const handleBackup = async () => {
    try {
      const payload = await createBackup()
      await saveBackupFile(payload)
      showSuccess("Backup saved. Keep it somewhere safe.", "Backup created")
    } catch (error) {
      showError(error, "Could not create backup.")
    }
  }

  const handleRestore = async () => {
    try {
      const content = await pickBackupFile()
      let payload: unknown
      try {
        payload = JSON.parse(content)
      } catch {
        throw new Error("This file is not valid JSON.")
      }
      const { diaryEntries, foodCache, meals } = await restoreBackup(payload)
      await Promise.all([refreshSettings(), refreshAuth()])
      showSuccess(
        `Restored ${diaryEntries} diary entries, ${foodCache} cached foods and ${meals} meals.`,
        "Backup restored",
      )
    } catch (error) {
      showError(error, "Could not restore backup.")
    }
  }

  return (
    <>
      <SettingsSection title="YAZIO cloud sync" icon="cloud" accent={colors.primary}>
        {/* Connectivity Status Banner */}
        <View
          className="flex-row items-center gap-2.5 border-b px-4 py-3"
          style={{
            borderBottomWidth: 1.5,
            borderBottomColor: colors.border,
            backgroundColor: authenticated
              ? settings.yazio_sync_enabled === 1
                ? `${colors.primary}14`
                : `${colors.warning}14`
              : colors.surfaceAlt,
          }}
        >
          <Box
            className="h-2.5 w-2.5 rounded-none"
            style={{
              backgroundColor: authenticated
                ? settings.yazio_sync_enabled === 1
                  ? colors.primary
                  : colors.warning
                : colors.textMuted,
            }}
          />
          {authenticated && settings.yazio_sync_enabled === 1 && pendingSync && pendingSync > 0 ? (
            <Box className="flex-1 flex-row flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <Text
                size="xs"
                bold
                className="uppercase tracking-widest"
                style={{
                  fontFamily: fonts.mono,
                  letterSpacing: 0.08,
                  color: colors.primary,
                }}
              >
                Sync on
              </Text>
              <Text
                size="xs"
                bold
                className="uppercase tracking-widest"
                style={{
                  fontFamily: fonts.mono,
                  letterSpacing: 0.08,
                  color: colors.warning,
                }}
              >
                {`${pendingSync} waiting`}
              </Text>
            </Box>
          ) : (
            <Text
              size="xs"
              bold
              className="flex-1 uppercase tracking-widest"
              style={{
                fontFamily: fonts.mono,
                letterSpacing: 0.08,
                color: authenticated
                  ? settings.yazio_sync_enabled === 1
                    ? colors.primary
                    : colors.warning
                  : colors.textMuted,
              }}
            >
              {authenticated
                ? settings.yazio_sync_enabled === 1
                  ? "Sync on"
                  : "Sync paused"
                : "Sync off"}
            </Text>
          )}
        </View>

        <SettingsRow
          icon="repeat"
          title="Automatic cloud sync"
          subtitle="As you log"
          right={
            <Switch
              value={settings.yazio_sync_enabled === 1}
              accessibilityLabel="Sync diary to YAZIO"
              onValueChange={async (v) => {
                try {
                  await updateSettings({ yazio_sync_enabled: v ? 1 : 0 })
                } catch (error) {
                  showError(error, "Could not update sync setting.")
                }
              }}
            />
          }
        />

        <View className="gap-2.5 p-4">
          <Plate>
            <Pressable
              onPress={async () => {
                if (syncing) return
                if (settings.yazio_sync_enabled !== 1) {
                  showWarning("Turn on automatic cloud sync first.", "Sync is off")
                  return
                }
                setSyncing(true)
                try {
                  const count = await syncPendingEntries()
                  await refreshPendingSync()
                  showSuccess(
                    count === 1
                      ? "Synced 1 entry."
                      : count === 0
                        ? "Everything is already synced."
                        : `Synced ${count} entries.`,
                    "Sync",
                  )
                } catch (error) {
                  showError(error, "Could not sync entries to YAZIO.")
                } finally {
                  setSyncing(false)
                }
              }}
              disabled={syncing}
              accessibilityState={{ disabled: syncing }}
              className="flex-row items-center justify-center gap-2 rounded-none border px-4 py-3 active:bg-background-100"
              style={{
                // Opaque blend, not a translucent tint: this pressable sits
                // directly on a Plate, whose ink sheet shows through alpha
                // fills and turns the button navy with blue text on it.
                backgroundColor: mixColors(colors.surface, colors.primary, 0.09),
                borderColor: colors.primary,
                borderWidth: borders.width,
                borderRadius: radii.none,
                opacity: syncing ? 0.6 : 1,
              }}
              accessibilityRole="button"
              accessibilityLabel="Sync pending entries now"
            >
              {syncing ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Feather name="upload-cloud" size={16} color={colors.primary} />
              )}
              <Text
                size="xs"
                bold
                className="font-mono uppercase tracking-widest"
                style={{
                  color: colors.primary,
                  fontFamily: fonts.mono,
                  letterSpacing: 0.08,
                }}
              >
                {syncing ? "Syncing…" : "Sync now"}
              </Text>
            </Pressable>
          </Plate>

          <Pressable
            onPress={async () => {
              if (importing) return
              setImporting(true)
              try {
                const { imported, skipped, failed, error } = await importFromYazio(toDateKey())
                await refreshSettings()
                if (error) {
                  showWarning(error, "Import failed")
                  return
                }
                if (failed > 0) {
                  showWarning(
                    `${imported} imported, ${failed} could not be loaded.`,
                    "Partial import",
                  )
                  return
                }
                if (imported > 0) {
                  showSuccess(
                    imported === 1
                      ? "Imported 1 food for today."
                      : `Imported ${imported} foods for today.`,
                    "Imported from YAZIO",
                  )
                } else if (skipped > 0) {
                  showSuccess("Today's foods are already up to date.", "Imported from YAZIO")
                } else {
                  showSuccess("Nothing new to import.", "Imported from YAZIO")
                }
              } catch (error) {
                showError(error, "Could not import from YAZIO.")
              } finally {
                setImporting(false)
              }
            }}
            disabled={importing}
            accessibilityState={{ disabled: importing }}
            className="flex-row items-center justify-center gap-2 rounded-none border px-4 py-3 active:bg-background-100"
            style={{
              backgroundColor: `${colors.lunch}18`,
              borderColor: colors.lunch,
              borderWidth: borders.width,
              borderRadius: radii.none,
              opacity: importing ? 0.6 : 1,
            }}
            accessibilityRole="button"
            accessibilityLabel="Import today from YAZIO"
          >
            {importing ? (
              <ActivityIndicator size="small" color={colors.lunch} />
            ) : (
              <Feather name="download-cloud" size={16} color={colors.lunch} />
            )}
            <Text
              size="xs"
              bold
              className="font-mono uppercase tracking-widest"
              style={{
                color: colors.lunch,
                fontFamily: fonts.mono,
                letterSpacing: 0.08,
              }}
            >
              {importing ? "Importing…" : "Import today"}
            </Text>
          </Pressable>
        </View>
      </SettingsSection>

      <SettingsSection title="Data and storage" icon="folder" accent={colors.warning}>
        <SettingsRow
          icon="download"
          title="Export diary (JSON)"
          subtitle="JSON file"
          onPress={() => void handleExport("json")}
        />
        <SettingsRow
          icon="file-text"
          title="Export diary (CSV)"
          subtitle="CSV file"
          onPress={() => void handleExport("csv")}
        />
        <SettingsRow
          icon="activity"
          title="Export weight (CSV)"
          subtitle="CSV file, kilograms"
          onPress={() => void handleHealthExport("weight")}
        />
        <SettingsRow
          icon="droplet"
          title="Export water (CSV)"
          subtitle="CSV file, one row per pour"
          onPress={() => void handleHealthExport("water")}
        />
        <SettingsRow
          icon="archive"
          title="Back up all data"
          subtitle="One file"
          onPress={handleBackup}
        />
        <SettingsRow
          icon="inbox"
          title="Restore from backup"
          subtitle="From file"
          onPress={() =>
            confirmAction({
              title: "Restore backup?",
              message:
                "This replaces all current diary entries, cached foods and meals on this device.",
              confirmLabel: "Restore",
              onConfirm: handleRestore,
            })
          }
        />
        <SettingsRow
          icon="trash-2"
          title="Clear downloaded foods"
          subtitle="Favorites are kept"
          danger
          last
          onPress={() => {
            confirmAction({
              title: "Clear downloaded foods?",
              message: "Removes downloaded foods. Favorites and their remembered portions stay.",
              confirmLabel: "Clear",
              onConfirm: async () => {
                try {
                  await clearFoodCache()
                  showSuccess("Downloaded foods cleared.", "Done")
                } catch (error) {
                  showError(error, "Could not clear downloaded foods.")
                }
              },
            })
          }}
        />
      </SettingsSection>
    </>
  )
})

const AccountSettings = memo(function AccountSettings({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void
}) {
  const router = useRouter()
  const { settings, refreshAuth, updateSettings } = useApp()
  const { showError } = useToast()
  const { colors } = useTheme()
  const [mcpExpanded, setMcpExpanded] = useState(false)

  const handleLogout = async () => {
    try {
      await logoutYazio()
    } catch (error) {
      showError(error, "Could not clear stored credentials.", "Sign out")
    }
    await refreshAuth()
    router.replace("/login")
  }

  return (
    <>
      <SettingsSection title="AI assistant" icon="cpu" accent={colors.dinner}>
        <SettingsRow
          icon="cpu"
          title="Enable AI assistant"
          subtitle="On-device key"
          right={
            <Switch
              value={settings.ai_enabled === 1}
              accessibilityLabel="Enable AI assistant"
              onValueChange={async (v) => {
                try {
                  await updateSettings({ ai_enabled: v ? 1 : 0 })
                } catch (error) {
                  showError(error, "Could not update AI setting.")
                }
              }}
            />
          }
          last={settings.ai_enabled !== 1}
          onPress={() => {
            if (settings.ai_enabled === 1) return
            void updateSettings({ ai_enabled: 1 }).catch((e) =>
              showError(e, "Could not update AI setting."),
            )
          }}
        />
        {settings.ai_enabled === 1 ? (
          <AiSettingsForm settings={settings} onDirtyChange={onDirtyChange} />
        ) : null}
      </SettingsSection>

      {Platform.OS === "web" ? (
        <SettingsSection title="Agent API" icon="terminal" accent={colors.dinner}>
          <SettingsRow
            icon="terminal"
            title="MCP endpoint"
            subtitle="Let AI agents read and log to your diary"
            last={!mcpExpanded}
            onPress={() => setMcpExpanded((v) => !v)}
            accessibilityLabel={mcpExpanded ? "Hide Agent API details" : "Show Agent API details"}
            right={
              <Feather
                name={mcpExpanded ? "chevron-down" : "chevron-right"}
                size={20}
                color={colors.textMuted}
              />
            }
          />
          {mcpExpanded ? (
            <View className="gap-1 border-t border-outline-100 p-4">
              <Text size="sm" className="leading-5" style={{ color: colors.textMuted }}>
                Point Claude Desktop, Cursor or any MCP client at{" "}
                <Text size="sm" className="" style={{ color: colors.text }}>
                  {getMcpOrigin()}/mcp
                </Text>{" "}
                to work with your diary.
              </Text>
              <Text size="xs" className="mt-2 leading-4" style={{ color: colors.textMuted }}>
                Set MCP_API_KEY on the server to protect this endpoint. Required in production.
              </Text>
              <Box className="mt-2 flex-row flex-wrap gap-1.5">
                {[
                  "get_diary",
                  "get_diary_stats",
                  "get_water",
                  "get_weight",
                  "get_meals",
                  "get_favorite_foods",
                  "get_goals",
                  "get_settings",
                  "get_health_summary",
                  "log_food",
                  "log_water",
                  "log_weight",
                  "log_meal",
                  "save_meal",
                  "update_food_entry",
                  "delete_food_entry",
                  "delete_water",
                  "delete_weight",
                  "delete_meal",
                  "toggle_favorite",
                  "set_goals",
                  "set_units",
                  "set_profile",
                ].map((tool) => (
                  <Box
                    key={tool}
                    className="rounded-none border border-outline-100 px-2 py-0.5"
                    style={{ backgroundColor: colors.surface }}
                  >
                    <Text size="xs" className="font-mono" style={{ color: colors.text }}>
                      {tool}
                    </Text>
                  </Box>
                ))}
              </Box>
            </View>
          ) : null}
        </SettingsSection>
      ) : null}

      <SettingsSection title="Account" icon="user" accent={colors.dinner}>
        <SettingsRow icon="info" title="Dietinator" subtitle={`v${getCurrentVersion()}`} last />
      </SettingsSection>

      <Box className="mt-4">
        <Plate>
          <Button
            size="lg"
            variant="outline"
            action="negative"
            onPress={handleLogout}
            className="w-full"
          >
            <ButtonText>Sign out of YAZIO</ButtonText>
          </Button>
        </Plate>
      </Box>
    </>
  )
})

function getMcpOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin
  }
  return "http://localhost:9082"
}
