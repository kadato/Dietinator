import { memo, useCallback, useRef, useState } from "react"
import type { ReactElement, RefObject } from "react"
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
} from "react-native"
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native"
import { useRouter } from "expo-router"
import { Feather } from "@expo/vector-icons"
import { Markdown } from "@/components/Markdown"
import { useOptionalAiChatModal } from "@/context/AiChatContext"
import { useTheme } from "@/hooks/useTheme"
import { withAlpha } from "@/utils/color"
import { formatTimeHM } from "@/utils/format"
import type { AiChatMessage } from "@/types"
import { fonts, borders, radii, plateShadow } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

/**
 * Chat bubbles and composer shared by the AI tab and the AI chat modal.
 * One copy only: the modal drifted gray because the two copies were edited
 * separately, so new chat UI goes here, never in a second copy.
 */

const TOOL_LABELS: Record<string, string> = {
  get_today_summary: "Checked today",
  get_diary: "Read diary",
  get_diary_stats: "Read diary stats",
  get_water: "Read water",
  get_weight: "Read weight",
  get_meals: "Read meals",
  get_favorite_foods: "Read favorites",
  get_goals: "Read goals",
  get_settings: "Read settings",
  get_health_summary: "Read health summary",
  search_foods: "Searched foods",
  log_food: "Logged food",
  log_water: "Logged water",
  log_weight: "Logged weight",
  log_meal: "Logged meal",
  save_meal: "Saved meal",
  update_food_entry: "Updated entry",
  delete_food_entry: "Deleted entry",
  delete_water: "Deleted water",
  delete_weight: "Deleted weight",
  delete_meal: "Deleted meal",
  toggle_favorite: "Updated favorite",
  set_goals: "Updated goals",
  set_units: "Updated units",
  set_profile: "Updated profile",
}

function toolLabel(name: string): string {
  const known = TOOL_LABELS[name]
  if (known) return known
  const words = name.replaceAll("_", " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function ChatToolChips({ toolCalls }: { toolCalls: AiChatMessage["tool_calls"] }) {
  const { colors } = useTheme()
  if (!toolCalls?.length) return null
  return (
    <Box className="mt-1.5 flex-row flex-wrap gap-1.5">
      {toolCalls.map((call, index) => (
        <Box
          key={`${call.id}-${index}`}
          className="flex-row items-center gap-1 rounded-none border px-2 py-0.5"
          style={{
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <Feather name="tool" size={11} color={colors.textMuted} />
          <Text
            size="xs"
            className="font-mono uppercase tracking-widest"
            style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.06 }}
          >
            {toolLabel(call.name)}
          </Text>
        </Box>
      ))}
    </Box>
  )
}

function ChatMessageInner({ item, compact }: { item: AiChatMessage; compact: boolean }) {
  const router = useRouter()
  const modal = useOptionalAiChatModal()
  const { colors } = useTheme()
  const accent = colors.weight ?? colors.primary

  const handleLinkPress = (url: string) => {
    if (url.startsWith("/")) {
      if (modal?.open) {
        modal.closeAiChat()
      }
      router.push(url as never)
      return true
    }
    return false
  }

  const isSettingsError =
    Boolean(item.is_error) &&
    Boolean(
      item.content?.includes("Settings") ||
      item.content?.includes("API key") ||
      item.content?.includes("section=account"),
    )

  if (item.role === "user") {
    return (
      <Box className={`mb-3 w-full flex-row justify-end ${compact ? "pl-6" : "pl-12"}`}>
        <Box
          className="max-w-full rounded-none border px-3.5 py-2.5"
          style={{
            backgroundColor: colors.primary,
            borderWidth: borders.width,
            borderColor: colors.primary,
            borderRadius: radii.none,
            boxShadow: "none",
            elevation: 0,
            flexShrink: 1,
          }}
        >
          <Text
            size="sm"
            className="leading-5"
            style={{ color: colors.onPrimary, fontFamily: fonts.mono }}
          >
            {item.content}
          </Text>
          {item.created_at ? (
            <Text
              size="xs"
              className="mt-0.5 text-right font-mono tabular-nums"
              style={{ color: colors.onPrimaryMuted, fontFamily: fonts.mono }}
            >
              {formatTimeHM(item.created_at)}
            </Text>
          ) : null}
        </Box>
      </Box>
    )
  }

  const hasToolCalls = (item.tool_calls?.length ?? 0) > 0
  const thinking = item.content === "" && !item.is_error && !hasToolCalls
  return (
    <Box
      className={`mb-3 w-full flex-row gap-2.5 ${compact ? "pr-6" : "pr-12"}`}
      style={{ alignItems: "flex-start" }}
    >
      <Box
        className="h-8 w-8 shrink-0 items-center justify-center rounded-none border"
        style={{
          // Violet carries the AI identity, matching the AI rail tab.
          backgroundColor: accent,
          borderWidth: borders.width,
          borderColor: colors.border,
          borderRadius: radii.none,
        }}
      >
        <Feather name="cpu" size={14} color={colors.onPrimary} />
      </Box>
      <Box
        className="min-w-0 rounded-none border px-3.5 py-2.5"
        style={{
          maxWidth: compact ? "82%" : "78%",
          alignSelf: "flex-start",
          flexShrink: 1,
          borderWidth: borders.width,
          borderRadius: radii.none,
          boxShadow: "none",
          elevation: 0,
          ...(item.is_error
            ? {
                borderColor: withAlpha(colors.danger, 0.35),
                backgroundColor: withAlpha(colors.danger, 0.08),
              }
            : {
                borderColor: colors.border,
                backgroundColor: colors.surface,
              }),
        }}
      >
        {thinking ? (
          <Box className="flex-row items-center gap-2 py-0.5">
            <ActivityIndicator size="small" color={accent} />
            <Text
              size="sm"
              className="font-mono"
              style={{ fontFamily: fonts.mono, color: colors.textMuted }}
            >
              Thinking…
            </Text>
          </Box>
        ) : (
          <>
            <Markdown
              source={item.content || (item.is_error ? "The assistant ran into an error." : "")}
              bodySize="lg"
              onLinkPress={handleLinkPress}
            />
            {isSettingsError ? (
              <Pressable
                onPress={() => {
                  if (modal?.open) {
                    modal.closeAiChat()
                  }
                  router.push({ pathname: "/(tabs)/settings", params: { section: "account" } })
                }}
                accessibilityRole="button"
                accessibilityLabel="Open AI and Account settings"
                className="mt-2.5 cursor-pointer flex-row items-center gap-1.5 self-start rounded-none border px-2.5 py-1.5 active:bg-background-100"
                style={{
                  borderWidth: borders.width,
                  borderColor: colors.primary,
                  backgroundColor: withAlpha(colors.primary, 0.1),
                }}
              >
                <Feather name="settings" size={12} color={colors.primary} />
                <Text
                  size="xs"
                  bold
                  className="font-mono uppercase tracking-widest"
                  style={{ fontFamily: fonts.mono, letterSpacing: 0.04, color: colors.primary }}
                >
                  Open AI Settings
                </Text>
              </Pressable>
            ) : null}
            <ChatToolChips toolCalls={item.tool_calls} />
            {item.created_at ? (
              <Text
                size="xs"
                className="mt-1.5 font-mono tabular-nums"
                style={{ fontFamily: fonts.mono, color: colors.textMuted }}
              >
                {formatTimeHM(item.created_at)}
              </Text>
            ) : null}
          </>
        )}
      </Box>
    </Box>
  )
}

/**
 * Memoized row so a streaming token re-renders only the growing bubble.
 * Without this the whole transcript re-renders 20-60 times a second, which
 * collapses mid-range Android phones. Keep renderItem/keyExtractor in
 * useCallback (see ChatMessageList) or memoization never engages.
 */
export const ChatMessage = memo(ChatMessageInner)

/**
 * One inverted transcript list for the AI tab and the AI modal. Inverted
 * keeps new turns at the visual bottom with no scroll arithmetic, and
 * stick-to-bottom releases the moment the reader scrolls up: a "Latest"
 * pill appears instead of yanking the reader back down mid-token.
 */
export function ChatMessageList({
  messages,
  compact,
  emptyState,
}: {
  /** Newest first. Callers pass [...messages].reverse(). */
  messages: AiChatMessage[]
  compact: boolean
  emptyState?: ReactElement
}) {
  const { colors } = useTheme()
  const listRef = useRef<FlatList>(null)
  const [showJump, setShowJump] = useState(false)

  const renderChatItem = useCallback(
    ({ item }: { item: AiChatMessage }) => <ChatMessage item={item} compact={compact} />,
    [compact],
  )
  const chatKey = useCallback((item: AiChatMessage) => String(item.id ?? item.created_at), [])
  // Inverted lists read offset 0 as the bottom. Past ~160px the reader has
  // left the tail, so offer an explicit way back instead of auto-scrolling.
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setShowJump(event.nativeEvent.contentOffset.y > 160)
  }, [])
  const jumpToLatest = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true })
  }, [])

  if (messages.length === 0 && emptyState) {
    return (
      <FlatList
        data={[]}
        renderItem={null}
        ListEmptyComponent={emptyState}
        contentContainerClassName="flex-grow justify-center pb-24"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      />
    )
  }

  return (
    <Box className="flex-1">
      <FlatList
        ref={listRef}
        data={messages}
        renderItem={renderChatItem}
        keyExtractor={chatKey}
        inverted
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={7}
        updateCellsBatchingPeriod={80}
        maintainVisibleContentPosition={
          Platform.OS === "ios" ? { minIndexForVisible: 0 } : undefined
        }
        contentContainerClassName="px-4 pb-20 pt-3"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={handleScroll}
      />
      {showJump ? (
        <Pressable
          onPress={jumpToLatest}
          accessibilityRole="button"
          accessibilityLabel="Jump to latest messages"
          className="cursor-pointer flex-row items-center gap-1.5 self-center rounded-none border px-3 py-2 active:bg-background-100"
          style={{
            ...plateShadow(colors),
            position: "absolute",
            bottom: 12,
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: colors.surface,
          }}
        >
          <Feather name="arrow-down" size={14} color={colors.primary} />
          <Text
            size="xs"
            bold
            className="font-mono uppercase tracking-widest"
            style={{ fontFamily: fonts.mono, letterSpacing: 0.06, color: colors.text }}
          >
            Latest
          </Text>
        </Pressable>
      ) : null}
    </Box>
  )
}

/**
 * Single message composer. One bordered box holds the field and the send
 * key, so the bar reads as one control. The border turns violet on focus;
 * the send key is solid violet when ready.
 */
export function ChatComposer({
  draft,
  setDraft,
  canSend,
  busy,
  configured,
  onSubmit,
  onStop,
  inputRef,
  bottomPad = 0,
}: {
  draft: string
  setDraft: (value: string) => void
  canSend: boolean
  busy: boolean
  configured: boolean
  onSubmit: () => void
  onStop: () => void
  inputRef?: RefObject<TextInput | null>
  /** Extra space under the bar for modal safe areas. */
  bottomPad?: number
}) {
  const { colors } = useTheme()
  const [focused, setFocused] = useState(false)
  const accent = colors.weight ?? colors.primary
  return (
    <Box
      className="px-3 pt-2"
      style={{
        paddingBottom: 12 + bottomPad,
        backgroundColor: "transparent",
      }}
    >
      <Box
        className="flex-row items-end"
        style={{
          ...plateShadow(colors),
          gap: 8,
          backgroundColor: configured ? colors.surface : colors.surfaceAlt,
          borderWidth: borders.width,
          borderColor: focused && configured ? accent : colors.border,
          borderRadius: radii.none,
          padding: 6,
          paddingLeft: 12,
        }}
      >
        <TextInput
          ref={inputRef as never}
          value={draft}
          onChangeText={setDraft}
          placeholder={configured ? "Ask about your diet…" : "Enable AI in Settings"}
          placeholderTextColor={colors.textMuted}
          editable={configured}
          multiline
          numberOfLines={1}
          style={[styles.input, { flex: 1, color: colors.text, fontFamily: fonts.mono }]}
          selectionColor={accent}
          accessibilityLabel="Message the AI assistant"
          returnKeyType="send"
          enterKeyHint="send"
          blurOnSubmit={false}
          onSubmitEditing={canSend ? onSubmit : undefined}
          onKeyPress={(event) => {
            // Web textareas take Enter as a newline. Plain Enter sends like
            // native return, Shift+Enter keeps the newline.
            if (Platform.OS !== "web") return
            const native = event.nativeEvent as { key?: string; shiftKey?: boolean }
            if (native.key === "Enter" && !native.shiftKey) {
              ;(event as unknown as { preventDefault?: () => void }).preventDefault?.()
              if (canSend) onSubmit()
            }
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {busy ? (
          <Pressable
            onPress={onStop}
            accessibilityRole="button"
            accessibilityLabel="Stop generating"
            className="shrink-0 cursor-pointer items-center justify-center rounded-none border active:bg-background-100"
            style={{
              width: 48,
              minHeight: 48,
              alignSelf: "stretch",
              borderWidth: borders.width,
              borderColor: colors.danger,
              borderRadius: radii.none,
              backgroundColor: withAlpha(colors.danger, 0.12),
            }}
          >
            <Feather name="square" size={16} color={colors.danger} />
          </Pressable>
        ) : (
          <Pressable
            onPress={onSubmit}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel="Send message"
            className="shrink-0 cursor-pointer items-center justify-center rounded-none border active:bg-background-100"
            style={{
              width: 48,
              minHeight: 48,
              alignSelf: "stretch",
              backgroundColor: canSend ? accent : "transparent",
              borderWidth: borders.width,
              borderColor: canSend ? accent : colors.border,
              borderRadius: radii.none,
            }}
          >
            <Feather
              name="arrow-up"
              size={20}
              color={canSend ? colors.onPrimary : colors.textMuted}
            />
          </Pressable>
        )}
      </Box>
    </Box>
  )
}

// The composer row is 48 tall, the send key's minHeight. Symmetric vertical
// padding makes the single-line field and its placeholder 48 tall on native
// too. The placeholder then centers against the key instead of sitting low.
const INPUT_PADDING_Y = Platform.select({ ios: 14, android: 13, default: 11 })

const styles = StyleSheet.create({
  input: {
    fontSize: 14,
    lineHeight: 20,
    maxHeight: 110,
    paddingTop: INPUT_PADDING_Y,
    paddingBottom: INPUT_PADDING_Y,
    paddingHorizontal: 0,
    fontFamily: fonts.mono,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
})
