import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react"
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native"
import { useFocusEffect, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Feather } from "@expo/vector-icons"
import { useAiChat } from "@/hooks/useAiChat"
import { useApp } from "@/context/AppContext"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { usePressedState } from "@/hooks/usePressedState"
import { ChatComposer, ChatMessageList } from "@/components/ai-chat"
import {
  classifyPendingRisk,
  summarizePendingConfirmations,
  summarizePendingFromDb,
} from "@/components/ai-summary"
import { withAlpha } from "@/utils/color"
import { confirmAction } from "@/utils/confirm"
import { AI_PRESETS, presetPrompt, type AiPreset } from "@/services/ai/presets"
import { fonts, borders, radii, layout, plateShadow } from "@/theme"
import { Plate } from "@/components/Plate"
import { IconWell } from "@/components/IconWell"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

function PresetCards({
  presets,
  layout,
  compact,
  configured,
  busy,
  colors,
  onSelect,
}: {
  presets: AiPreset[]
  layout: "grid" | "list"
  compact: boolean
  configured: boolean
  busy: boolean
  colors: ReturnType<typeof useTheme>["colors"]
  onSelect: (preset: AiPreset) => void
}) {
  const grid = layout === "grid"
  const accent = colors.weight ?? colors.primary
  return (
    <Box className={grid ? "w-full flex-row flex-wrap justify-center gap-2" : "mt-3 gap-2"}>
      {presets.map((preset) => (
        <Pressable
          key={preset.id}
          onPress={() => onSelect(preset)}
          disabled={!configured || busy}
          accessibilityRole="button"
          accessibilityLabel={`Preset: ${preset.title}`}
          accessibilityState={{ disabled: !configured || busy }}
          className="p-3"
          style={{
            ...plateShadow(colors),
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: colors.surface,
            opacity: configured && !busy ? 1 : 0.55,
            ...(grid
              ? {
                  // Web calc() widths never resolve on native and overflow
                  // 320px phones. One column when compact, two otherwise.
                  flexGrow: 1,
                  flexBasis: compact ? "100%" : "48%",
                  maxWidth: 240,
                }
              : {}),
          }}
        >
          <Box className="flex-row items-center gap-2">
            <Box
              className={
                grid ? "h-8 w-8 items-center justify-center" : "h-7 w-7 items-center justify-center"
              }
              style={{
                borderWidth: grid ? borders.width : borders.widthThin,
                borderColor: colors.border,
                borderRadius: radii.none,
                backgroundColor: withAlpha(accent, grid ? 0.12 : 0.1),
              }}
            >
              <Feather
                name={preset.icon as keyof typeof Feather.glyphMap}
                size={grid ? 14 : 12}
                color={accent}
              />
            </Box>
            <Text
              size="sm"
              bold
              className="flex-1 uppercase"
              style={{ fontFamily: fonts.mono, letterSpacing: 0.04, color: colors.text }}
            >
              {preset.title}
            </Text>
          </Box>
          <Text
            size="xs"
            className={grid ? "mt-1.5 leading-4" : "mt-1 leading-4"}
            style={{ fontFamily: fonts.mono, color: colors.textMuted }}
          >
            {preset.subtitle}
          </Text>
        </Pressable>
      ))}
    </Box>
  )
}

export default function AiScreen() {
  const router = useRouter()
  const { settings } = useApp()
  const { colors } = useTheme()
  const { width, isWide, isLarge } = useLayout()
  const insets = useSafeAreaInsets()
  const { messages, busy, pending, send, stop, confirm, clear } = useAiChat()
  const [draft, setDraft] = useState("")
  const inputRef = useRef<TextInput>(null)
  const headerPress = usePressedState()
  const compact = width < 360

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web") return
      const handler = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null
        const inField = Boolean(target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
        if (event.key === "Escape" && busy) {
          event.preventDefault()
          stop()
          return
        }
        if (inField && target) {
          if (event.key === "Escape") target.blur()
          return
        }
        if (event.key === "/" && !busy) {
          event.preventDefault()
          inputRef.current?.focus()
        } else if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault()
          inputRef.current?.focus()
        }
      }
      window.addEventListener("keydown", handler)
      return () => window.removeEventListener("keydown", handler)
    }, [busy, stop]),
  )

  const configured = settings.ai_enabled === 1

  const submit = useCallback(() => {
    const text = draft.trim()
    if (!text || busy) return
    setDraft("")
    void send(text)
  }, [busy, draft, send])

  const reversedMessages = useMemo(() => [...messages].reverse(), [messages])

  const runPreset = useCallback(
    (preset: AiPreset) => {
      if (busy || !configured) return
      setDraft("")
      void send(presetPrompt(preset))
    },
    [busy, configured, send],
  )

  const handleClearHistory = useCallback(() => {
    confirmAction({
      title: "Clear conversation?",
      message: "This will remove all messages in the AI chat history.",
      confirmLabel: "Clear",
      onConfirm: () => {
        void clear()
      },
    })
  }, [clear])

  const emptyState = (
    <Box className="items-center px-5 pb-24 pt-8">
      <IconWell icon="cpu" accent={colors.weight ?? colors.primary} size={56} tone="tint" plated />
      <Text
        size={compact ? "lg" : "xl"}
        bold
        className="mt-4 text-center"
        style={{ fontFamily: fonts.mono, color: colors.text }}
      >
        How can I help you eat well?
      </Text>

      <Box className="mt-5 w-full">
        <Text
          size="xs"
          bold
          className="mb-2.5 text-center"
          style={{ fontFamily: fonts.mono, color: colors.textMuted }}
        >
          Try one of these
        </Text>
        <PresetCards
          presets={AI_PRESETS}
          layout="grid"
          compact={compact}
          configured={configured}
          busy={busy}
          colors={colors}
          onSelect={runPreset}
        />
      </Box>
    </Box>
  )

  const configBanner = (
    <Box
      className="mx-4 mt-3 flex-row items-center gap-3 px-3.5 py-3"
      style={{
        ...plateShadow(colors),
        borderWidth: borders.width,
        borderColor: withAlpha(colors.warning, 0.35),
        backgroundColor: withAlpha(colors.warning, 0.08),
        borderRadius: radii.none,
      }}
    >
      <Feather name="key" size={18} color={colors.warning} />
      <Box className="flex-1">
        <Text size="sm" bold style={{ fontFamily: fonts.mono, color: colors.text }}>
          AI needs setup
        </Text>
        <Text
          size="xs"
          className="mt-0.5 leading-4"
          style={{ fontFamily: fonts.mono, color: colors.textMuted }}
        >
          Add API key in Settings.
        </Text>
      </Box>
      <Pressable
        onPress={() => {
          router.push({ pathname: "/(tabs)/settings", params: { section: "account" } })
        }}
        accessibilityRole="button"
        accessibilityLabel="Open AI settings"
        hitSlop={8}
        className="px-3 py-1.5"
        style={{
          borderWidth: borders.width,
          borderColor: colors.warning,
          borderRadius: radii.none,
          backgroundColor: colors.warning,
        }}
      >
        <Text
          size="xs"
          bold
          className="uppercase"
          style={{ color: colors.onWarning, fontFamily: fonts.mono, letterSpacing: 0.06 }}
        >
          Open Settings
        </Text>
      </Pressable>
    </Box>
  )

  const [resolvedPending, setResolvedPending] = useState<{
    key: typeof pending
    text: string
  } | null>(null)
  useEffect(() => {
    if (pending.length === 0) return
    let cancelled = false
    void summarizePendingFromDb(pending).then((text) => {
      if (!cancelled) setResolvedPending({ key: pending, text })
    })
    return () => {
      cancelled = true
    }
  }, [pending])
  const pendingSummary =
    resolvedPending && resolvedPending.key === pending
      ? resolvedPending.text
      : summarizePendingConfirmations(pending)

  const pendingRisk = classifyPendingRisk(pending)
  const isDestructivePending = pendingRisk === "destructive"

  const confirmationCard =
    pending.length > 0 ? (
      <Box
        className="mx-4 mb-3 p-4"
        style={{
          ...plateShadow(colors),
          borderWidth: borders.width,
          borderColor: isDestructivePending ? colors.warning : colors.border,
          borderRadius: radii.none,
          backgroundColor: colors.surface,
        }}
      >
        <Box className="flex-row items-center gap-2">
          <Feather
            name={isDestructivePending ? "trash-2" : "alert-circle"}
            size={18}
            color={colors.warning}
          />
          <Text
            size="sm"
            bold
            className="flex-1 uppercase"
            style={{ fontFamily: fonts.mono, letterSpacing: 0.04, color: colors.text }}
          >
            {isDestructivePending ? "Confirm deletion?" : "Approve changes?"}
          </Text>
        </Box>
        <Text
          size="sm"
          className="mt-2 leading-5"
          style={{ fontFamily: fonts.mono, color: colors.text }}
        >
          {pendingSummary}
        </Text>
        <Box className="mt-3 flex-row gap-2">
          <Pressable
            onPress={() => void confirm(false)}
            accessibilityRole="button"
            accessibilityLabel="Decline assistant changes"
            className="flex-1 items-center justify-center py-2.5"
            style={{
              ...(isDestructivePending ? plateShadow(colors) : {}),
              minHeight: 44,
              borderWidth: borders.width,
              borderColor: isDestructivePending ? colors.primary : colors.border,
              borderRadius: radii.none,
              backgroundColor: isDestructivePending ? colors.primary : colors.surface,
            }}
          >
            <Text
              size="sm"
              bold
              className="uppercase"
              style={{
                fontFamily: fonts.mono,
                letterSpacing: 0.06,
                color: isDestructivePending ? colors.onPrimary : colors.text,
              }}
            >
              Decline
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void confirm(true)}
            accessibilityRole="button"
            accessibilityLabel={
              isDestructivePending
                ? "Confirm delete assistant changes"
                : "Approve assistant changes"
            }
            className="flex-1 items-center justify-center py-2.5"
            style={{
              ...(!isDestructivePending ? plateShadow(colors) : {}),
              minHeight: 44,
              borderWidth: borders.width,
              borderColor: isDestructivePending ? colors.warning : colors.primary,
              borderRadius: radii.none,
              backgroundColor: isDestructivePending ? colors.surface : colors.primary,
            }}
          >
            <Text
              size="sm"
              className="uppercase"
              style={{
                color: isDestructivePending ? colors.warning : colors.onPrimary,
                fontFamily: fonts.mono,
                fontWeight: "700",
                letterSpacing: 0.06,
              }}
            >
              {isDestructivePending ? "Delete" : "Approve"}
            </Text>
          </Pressable>
        </Box>
      </Box>
    ) : null

  const canSend = draft.trim().length > 0 && !busy && configured

  const renderChat = (empty: ReactElement) => (
    <KeyboardAvoidingView
      className="flex-1"
      behavior={
        Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined
      }
      keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
    >
      <ChatMessageList messages={reversedMessages} compact={compact} emptyState={empty} />
      {confirmationCard}
      <ChatComposer
        draft={draft}
        setDraft={setDraft}
        canSend={canSend}
        busy={busy}
        configured={configured}
        onSubmit={submit}
        onStop={stop}
        inputRef={inputRef}
        bottomPad={isWide ? insets.bottom : 0}
      />
    </KeyboardAvoidingView>
  )

  return (
    <View className="flex-1" style={{ backgroundColor: colors.background }}>
      <View
        style={{
          flex: 1,
          width: "100%",
          maxWidth: isWide ? layout.maxWidthXl : undefined,
          alignSelf: "center",
        }}
      >
        <Box
          style={{
            backgroundColor: colors.surface,
            borderBottomWidth: borders.width,
            borderColor: colors.border,
            paddingTop: 16,
          }}
          className="px-4 pb-3.5"
        >
          <Box className="flex-row items-center justify-between">
            <Box className="min-w-0 flex-1 flex-row items-center gap-2.5">
              <IconWell
                icon="cpu"
                accent={colors.weight ?? colors.primary}
                size={40}
                tone="tint"
                plated
              />
              <Box className="min-w-0 justify-center">
                <Text
                  className="uppercase"
                  style={{
                    color: colors.text,
                    fontFamily: fonts.mono,
                    fontWeight: "700",
                    fontSize: 17,
                    letterSpacing: 0.4,
                  }}
                >
                  Dietinator AI
                </Text>
              </Box>
            </Box>
            <Box className="ml-2 flex-row items-center gap-1">
              <Pressable
                onPress={handleClearHistory}
                disabled={messages.length === 0 || busy}
                hitSlop={8}
                onPressIn={headerPress.onPressIn}
                onPressOut={headerPress.onPressOut}
                accessibilityRole="button"
                accessibilityLabel="Clear chat history"
                accessibilityState={{ disabled: messages.length === 0 || busy }}
                className="h-11 w-11 items-center justify-center"
                style={[
                  plateShadow(colors),
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderWidth: borders.width,
                    borderColor: colors.border,
                    borderRadius: radii.none,
                    opacity: messages.length === 0 || busy ? 0.45 : headerPress.pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Feather name="trash-2" size={18} color={colors.textMuted} />
              </Pressable>
            </Box>
          </Box>
        </Box>

        {!configured ? configBanner : null}

        {isWide ? (
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              gap: isLarge ? 20 : 16,
              padding: isLarge ? 20 : 16,
              alignItems: "flex-start",
            }}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              style={{
                width: isLarge ? 340 : 300,
                flexGrow: 0,
                flexShrink: 0,
                alignSelf: "stretch",
              }}
              contentContainerStyle={{ gap: 12 }}
            >
              <Plate>
                <Box
                  className="p-4"
                  style={{
                    borderWidth: borders.width,
                    borderColor: colors.border,
                    borderRadius: radii.none,
                    backgroundColor: colors.surface,
                  }}
                >
                  <Box className="flex-row items-center gap-2.5">
                    <IconWell
                      icon="cpu"
                      accent={colors.weight ?? colors.primary}
                      size={36}
                      tone="tint"
                      plated
                    />
                    <Box>
                      <Text
                        size="sm"
                        bold
                        className="uppercase"
                        style={{ fontFamily: fonts.mono, letterSpacing: 0.04, color: colors.text }}
                      >
                        Quick prompts
                      </Text>
                    </Box>
                  </Box>
                  <PresetCards
                    presets={AI_PRESETS}
                    layout="list"
                    compact={compact}
                    configured={configured}
                    busy={busy}
                    colors={colors}
                    onSelect={runPreset}
                  />
                </Box>
              </Plate>

              <Plate>
                <Box
                  className="p-3"
                  style={{
                    borderWidth: borders.width,
                    borderColor: colors.border,
                    borderRadius: radii.none,
                    backgroundColor: colors.surface,
                  }}
                >
                  <Text
                    size="2xs"
                    bold
                    className="uppercase"
                    style={{ fontFamily: fonts.mono, letterSpacing: 0.08, color: colors.textMuted }}
                  >
                    Shortcuts
                  </Text>
                  <Box className="mt-2 gap-1">
                    {[
                      ["Enter", "Send"],
                      ["Esc", "Stop"],
                      ["/ or ⌘K", "Focus"],
                    ].map(([k, v]) => (
                      <Box key={k} className="flex-row items-center justify-between">
                        <Box
                          className="px-1.5 py-0.5"
                          style={{
                            borderWidth: borders.widthThin,
                            borderColor: colors.border,
                            borderRadius: radii.none,
                            backgroundColor: colors.surfaceAlt,
                          }}
                        >
                          <Text
                            size="2xs"
                            bold
                            style={{ fontFamily: fonts.mono, color: colors.text }}
                          >
                            {k}
                          </Text>
                        </Box>
                        <Text
                          size="2xs"
                          className="uppercase tracking-widest"
                          style={{ fontFamily: fonts.mono, color: colors.textMuted }}
                        >
                          {v}
                        </Text>
                      </Box>
                    ))}
                  </Box>
                </Box>
              </Plate>
            </ScrollView>

            <Plate style={{ flex: 1, minWidth: 0, alignSelf: "stretch" }}>
              <View
                style={{
                  flex: 1,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  flexDirection: "column",
                }}
              >
                {renderChat(
                  <Box className="items-center px-6 py-12">
                    <IconWell
                      icon="cpu"
                      accent={colors.weight ?? colors.primary}
                      size={64}
                      tone="tint"
                      plated
                    />
                    <Text
                      size="md"
                      bold
                      className="mt-4 text-center"
                      style={{ fontFamily: fonts.mono, color: colors.text }}
                    >
                      How can I help you eat well?
                    </Text>
                  </Box>,
                )}
              </View>
            </Plate>
          </View>
        ) : (
          renderChat(emptyState)
        )}
      </View>
    </View>
  )
}
