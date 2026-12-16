import type { ReactNode } from "react"
import { View } from "react-native"
import { Card } from "@ui/card"
import { Text } from "@ui/text"
import { Box } from "@ui/box"
import { useTheme } from "@/hooks/useTheme"
import { Plate } from "@/components/Plate"

type Props = {
  title: string
  children: ReactNode
}

export function SettingsSection({ title, children }: Props) {
  const { colors } = useTheme()
  return (
    <Box className="mb-5">
      <Box className="mb-2 flex-row items-center gap-2 px-1">
        <View style={{ width: 4, height: 14, backgroundColor: colors.primary }} />
        <Text
          size="sm"
          bold
          className="uppercase tracking-wider"
          style={{ color: colors.text, letterSpacing: 0.06 }}
        >
          {title}
        </Text>
      </Box>
      <Plate>
        <Card variant="elevated" className="overflow-hidden rounded-none p-0">
          {children}
        </Card>
      </Plate>
    </Box>
  )
}
