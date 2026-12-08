import { Feather } from "@expo/vector-icons"
import { Pressable } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { fonts, radii } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

type Props = {
  visible: boolean
  resetting?: boolean
  onReset: () => void
  onExit: () => void
}

export function DemoBanner({ visible, resetting = false, onReset, onExit }: Props) {
  const { colors } = useTheme()
  const { width } = useLayout()
  const narrow = width < 360
  const insets = useSafeAreaInsets()

  if (!visible) return null

  return (
    <Box
      className={`flex-row items-center justify-center border-b bg-background-info ${narrow ? "gap-1.5 px-3 py-2" : "gap-2 px-4 py-2.5"}`}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      accessibilityLabel="Demo mode. Sample data resets daily."
      style={{
        borderWidth: 0,
        borderBottomWidth: 1.5,
        borderColor: colors.border,
        borderRadius: radii.none,
        boxShadow: "none",
        elevation: 0,
        paddingTop: narrow ? 8 : 10,
        paddingLeft: insets.left + (narrow ? 12 : 16),
        paddingRight: insets.right + (narrow ? 12 : 16),
      }}
    >
      <Feather
        name="play-circle"
        size={16}
        color={colors.primary}
        style={{ flexShrink: 0, marginTop: 1 }}
      />
      <Text
        size="sm"
        className="min-w-0 flex-1"
        style={{
          color: colors.text,
          fontFamily: fonts.mono,
          fontVariant: ["tabular-nums"],
          textTransform: "uppercase",
          letterSpacing: narrow ? 0.2 : 0.4,
          fontSize: narrow ? 11 : 12,
          lineHeight: narrow ? 15 : 18,
          fontWeight: "700",
        }}
      >
        {narrow ? "Demo. Resets daily" : "Demo. Sample data resets daily"}
      </Text>
      <Pressable
        onPress={onReset}
        disabled={resetting}
        accessibilityRole="button"
        accessibilityLabel="Reset demo data"
        accessibilityHint="Reseeds the sample meals, weight, and water"
        hitSlop={8}
        style={{
          borderWidth: 1.5,
          borderColor: colors.primary,
          backgroundColor: resetting ? "transparent" : colors.primary,
          paddingHorizontal: narrow ? 8 : 10,
          paddingVertical: 6,
          minHeight: 34,
          justifyContent: "center",
          opacity: resetting ? 0.6 : 1,
          marginLeft: narrow ? 2 : 8,
          flexShrink: 0,
        }}
      >
        <Text
          size="xs"
          bold
          style={{
            color: resetting ? colors.primary : colors.onPrimary,
            fontFamily: fonts.mono,
            textTransform: "uppercase",
            letterSpacing: 0.06,
          }}
        >
          {resetting ? "Working" : "Reset"}
        </Text>
      </Pressable>
      <Pressable
        onPress={onExit}
        disabled={resetting}
        accessibilityRole="button"
        accessibilityLabel="Exit demo"
        accessibilityHint="Signs out of the demo and returns to the login screen"
        hitSlop={8}
        style={{
          borderWidth: 1.5,
          borderColor: colors.border,
          backgroundColor: "transparent",
          paddingHorizontal: narrow ? 8 : 10,
          paddingVertical: 6,
          minHeight: 34,
          justifyContent: "center",
          opacity: resetting ? 0.6 : 1,
          flexShrink: 0,
        }}
      >
        <Text
          size="xs"
          bold
          style={{
            color: colors.textMuted,
            fontFamily: fonts.mono,
            textTransform: "uppercase",
            letterSpacing: 0.06,
          }}
        >
          Exit
        </Text>
      </Pressable>
    </Box>
  )
}
