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
  /** Section icon. */
  icon: ComponentProps<typeof Feather>["name"]
  /** Well fill. Defaults to primary. */
  accent?: string
  children: ReactNode
}

/**
 * Settings section header over a plated card, matching ScreenHeader at a
 * smaller size: plated solid well, bold uppercase title.
 */
export function SettingsSection({ title, icon, accent, children }: Props) {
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
        <IconWell icon={icon} accent={wellAccent} size={40} plated />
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
