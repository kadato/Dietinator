import type { ComponentProps, ReactNode } from "react"
import { View } from "react-native"
import { Feather } from "@expo/vector-icons"
import { Card } from "@ui/card"
import { Text } from "@ui/text"
import { Box } from "@ui/box"
import { useTheme } from "@/hooks/useTheme"
import { fonts } from "@/theme"
import { Plate } from "@/components/Plate"
import { IconWell } from "@/components/IconWell"

type Props = {
  title: string
  /** Section icon. When set, the header shows a plated solid well. */
  icon?: ComponentProps<typeof Feather>["name"]
  /** Well fill. Defaults to primary. */
  accent?: string
  subtitle?: string
  children: ReactNode
}

/**
 * Settings section header over a plated card. With an icon, the header is
 * the same pattern as ScreenHeader at a smaller size: plated solid well,
 * bold uppercase title, muted subtitle. Without one it keeps the accent
 * tick, but the title still gets real weight (the gluestack bold prop is
 * a no-op in this theme, so weight is set inline).
 */
export function SettingsSection({ title, icon, accent, subtitle, children }: Props) {
  const { colors } = useTheme()
  const wellAccent = accent ?? colors.primary
  return (
    <Box className="mb-5">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          marginBottom: 8,
          paddingHorizontal: 4,
        }}
      >
        {icon ? (
          <IconWell icon={icon} accent={wellAccent} size={40} plated />
        ) : (
          <View style={{ width: 4, height: 14, backgroundColor: colors.primary }} />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={{
              fontFamily: fonts.mono,
              fontWeight: "700",
              fontSize: 15,
              letterSpacing: 0.4,
              textTransform: "uppercase",
              color: colors.text,
            }}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={2}
              style={{
                fontFamily: fonts.mono,
                fontSize: 13,
                lineHeight: 18,
                color: colors.textMuted,
                marginTop: 1,
              }}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      <Plate>
        <Card variant="elevated" className="overflow-hidden rounded-none p-0">
          {children}
        </Card>
      </Plate>
    </Box>
  )
}
