import { ActivityIndicator, Pressable } from "react-native"
import { useTheme } from "@/hooks/useTheme"
import { fonts, borders, radii, chipTint } from "@/theme"
import { BannerShell, BannerText } from "@/components/BannerShell"
import { IconWell } from "@/components/IconWell"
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

  if (pendingCount <= 0) return null

  return (
    <BannerShell className="flex-row items-center" backgroundColor={chipTint(colors.primary)}>
      <IconWell icon="upload-cloud" accent={colors.primary} size={28} tone="tint" />
      <BannerText className="flex-1">
        {pendingCount === 1 ? "1 entry waiting to sync" : `${pendingCount} entries waiting to sync`}
      </BannerText>
      <Pressable
        onPress={onSync}
        disabled={syncing}
        className="flex-row items-center justify-center gap-1.5 px-3"
        style={{
          minHeight: 44,
          minWidth: 44,
          borderWidth: borders.width,
          borderColor: colors.primary,
          borderRadius: radii.none,
          backgroundColor: syncing ? chipTint(colors.primary) : colors.primary,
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
    </BannerShell>
  )
}
