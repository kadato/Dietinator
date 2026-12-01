import { ActivityIndicator, Pressable } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useTheme } from "@/hooks/useTheme"
import { fonts, borders, radii } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

type Props = {
  pendingCount: number
  syncing?: boolean
  onSync: () => void
}

/**
 * Outbound YAZIO queue indicator. Appears under the offline banner while
 * local diary rows still wait for a push, with a one-tap retry. Renders
 * nothing when the queue is empty.
 */
export function SyncQueueBanner({ pendingCount, syncing = false, onSync }: Props) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()

  if (pendingCount <= 0) return null

  return (
    <Box
      className="flex-row items-center gap-2 border-b px-4 py-2.5"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        borderWidth: 0,
        borderBottomWidth: borders.width,
        borderColor: colors.border,
        borderRadius: radii.none,
        backgroundColor: `${colors.primary}14`,
        boxShadow: "none",
        elevation: 0,
        paddingTop: 10,
        paddingLeft: insets.left + 16,
        paddingRight: insets.right + 16,
      }}
    >
      <Feather
        name="upload-cloud"
        size={16}
        color={colors.primary}
        style={{ flexShrink: 0, marginTop: 1 }}
      />
      <Text
        size="sm"
        className="flex-1"
        style={{
          color: colors.text,
          fontFamily: fonts.mono,
          fontVariant: ["tabular-nums"],
          textTransform: "uppercase",
          letterSpacing: 0.4,
          fontSize: 12,
          lineHeight: 18,
          fontWeight: "700",
        }}
      >
        {pendingCount === 1 ? "1 entry waiting to sync" : `${pendingCount} entries waiting to sync`}
      </Text>
      <Pressable
        onPress={onSync}
        disabled={syncing}
        hitSlop={8}
        className="flex-row items-center gap-1.5 border px-2.5 py-1"
        style={{
          borderWidth: borders.width,
          borderColor: colors.primary,
          borderRadius: radii.none,
          backgroundColor: syncing ? `${colors.primary}14` : colors.primary,
          opacity: syncing ? 0.7 : 1,
        }}
        accessibilityRole="button"
        accessibilityLabel={syncing ? "Syncing entries" : "Sync pending entries now"}
        accessibilityState={{ disabled: syncing }}
      >
        {syncing ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        <Text
          size="xs"
          bold
          style={{
            color: syncing ? colors.primary : colors.onPrimary,
            fontFamily: fonts.mono,
            textTransform: "uppercase",
            letterSpacing: 0.06,
          }}
        >
          {syncing ? "Syncing" : "Sync"}
        </Text>
      </Pressable>
    </Box>
  )
}
