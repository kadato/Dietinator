import { View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { topInset } from "@/components/modal-shell"

type Props = {
  backgroundColor?: string
}

/**
 * Defends the mobile top status bar area (clock, battery, camera hole cutout, notch)
 * by rendering a solid theme-colored spacer outside the scrollable view hierarchy.
 *
 * This prevents scrolling content from passing behind the system status bar,
 * keeping the time, battery, and icons perfectly legible while framing the camera hole nicely.
 */
export function StatusBarGuard({ backgroundColor }: Props) {
  const insets = useSafeAreaInsets()
  const { colors } = useTheme()
  const { isWide } = useLayout()

  // On wide screens (desktop web) there is no mobile status bar.
  if (isWide) return null

  const safeTop = topInset(insets)
  if (safeTop <= 0) return null

  return (
    <View
      style={{
        height: safeTop,
        width: "100%",
        backgroundColor: backgroundColor ?? colors.background,
        zIndex: 100,
      }}
      pointerEvents="none"
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
    />
  )
}
