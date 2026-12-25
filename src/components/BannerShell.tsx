import type { ReactNode } from "react"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useTheme } from "@/hooks/useTheme"
import { borders, fonts, radii } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

export function BannerShell({
  children,
  className = "",
  backgroundColor,
}: {
  children: ReactNode
  className?: string
  backgroundColor?: string
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()

  return (
    <Box
      className={`gap-2 pb-2.5 ${className}`}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        borderWidth: 0,
        borderBottomWidth: borders.width,
        borderColor: colors.border,
        borderRadius: radii.none,
        boxShadow: "none",
        elevation: 0,
        paddingTop: 10,
        paddingLeft: insets.left + 16,
        paddingRight: insets.right + 16,
        ...(backgroundColor ? { backgroundColor } : {}),
      }}
    >
      {children}
    </Box>
  )
}

export function BannerText({ children, className }: { children: ReactNode; className?: string }) {
  const { colors } = useTheme()
  return (
    <Text
      size="sm"
      className={className}
      style={{
        color: colors.text,
        fontFamily: fonts.mono,
        fontVariant: ["tabular-nums"],
        fontSize: 13,
        lineHeight: 18,
        fontWeight: "700",
      }}
    >
      {children}
    </Text>
  )
}
