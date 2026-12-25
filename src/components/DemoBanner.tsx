import { Pressable } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { fonts, radii } from "@/theme"
import { IconWell } from "@/components/IconWell"
import { Plate } from "@/components/Plate"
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
  const { width, isWide, contentMaxWidth } = useLayout("wide")
  const narrow = width < 360
  const insets = useSafeAreaInsets()

  if (!visible) return null

  const icon = <IconWell icon="play-circle" accent={colors.primary} size={28} tone="tint" plated />

  const labelText = (
    <Text
      size="sm"
      className={isWide ? "min-w-0" : "min-w-0 flex-1"}
      style={{
        color: colors.text,
        fontFamily: fonts.mono,
        fontVariant: ["tabular-nums"],
        fontSize: 13,
        lineHeight: 18,
        fontWeight: "700",
      }}
    >
      {narrow ? "Demo. Resets daily" : "Demo. Sample data resets daily"}
    </Text>
  )

  const resetButton = (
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
        backgroundColor: resetting ? "transparent" : `${colors.primary}26`,
        paddingHorizontal: narrow ? 8 : 10,
        paddingVertical: 6,
        minHeight: 40,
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
          // primaryStrong, not primary: this label sits on a primary tint and
          // primary on its own tint fell under 4.5:1 in light.
          color: colors.primaryStrong,
          fontFamily: fonts.mono,
          textTransform: "uppercase",
          letterSpacing: 0.06,
        }}
      >
        {resetting ? "Working" : "Reset"}
      </Text>
    </Pressable>
  )

  const exitButton = (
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
        backgroundColor: colors.surface,
        paddingHorizontal: narrow ? 8 : 10,
        paddingVertical: 6,
        minHeight: 40,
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
  )

  // Wide screens: a contained plated strip aligned with the diary columns
  // below, instead of a full-bleed bar with text and buttons flung to the
  // screen edges. Mobile keeps the edge-to-edge info strip.
  if (isWide) {
    return (
      <Box
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel="Demo mode. Sample data resets daily."
        style={{
          alignItems: "center",
          paddingLeft: insets.left + 24,
          paddingRight: insets.right + 24,
          paddingTop: 12,
        }}
      >
        <Plate style={{ width: "100%", maxWidth: contentMaxWidth }}>
          <Box
            className="flex-row items-center gap-2"
            style={{
              borderWidth: 1.5,
              borderColor: colors.border,
              borderRadius: radii.none,
              backgroundColor: colors.surface,
              paddingHorizontal: 16,
              paddingVertical: 10,
            }}
          >
            {icon}
            {labelText}
            {resetButton}
            {exitButton}
          </Box>
        </Plate>
      </Box>
    )
  }

  return (
    <Box
      className={`flex-row items-center justify-center bg-background-info ${narrow ? "gap-1.5" : "gap-2"}`}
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
        paddingBottom: narrow ? 8 : 10,
        paddingLeft: insets.left + (narrow ? 12 : 16),
        paddingRight: insets.right + (narrow ? 12 : 16),
      }}
    >
      {icon}
      {labelText}
      {resetButton}
      {exitButton}
    </Box>
  )
}
