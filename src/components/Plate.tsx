import type { ReactNode } from "react"
import { View, type StyleProp, type ViewStyle } from "react-native"
import { useTheme } from "@/hooks/useTheme"
import { plates } from "@/theme"

type Props = {
  children: ReactNode
  /** Plate offset. Default is the md plate (3px, see `plates` in theme tokens). */
  offset?: number
  /** Margins and sizing for the outer wrapper. The plate sheet extends
      `offset` px past the right and bottom edges; keep that much gutter. */
  style?: StyleProp<ViewStyle>
  className?: string
}

/**
 * Hard plate shadow (Physiquinator): a solid sheet in the border ink offset
 * behind content. Rendered as a sibling view so it stays crisp on native
 * and web, unlike blur shadows. Wrap a card, bar, or button in this when
 * the surface should sit on the paper instead of flush with it.
 */
export function Plate({ children, offset = plates.md, style, className }: Props) {
  const { colors } = useTheme()
  return (
    // zIndex 0 makes the wrapper a stacking context on web, so the sheet's
    // zIndex -1 stays inside the plate instead of escaping behind ancestor
    // backgrounds. Without it, CSS painting order puts the absolutely
    // positioned sheet above static children such as a raw TextInput
    // textarea (native keeps sibling order, web does not), burying the
    // field under solid ink.
    <View className={className} style={[{ position: "relative", zIndex: 0 }, style]}>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          zIndex: -1,
          top: offset,
          left: offset,
          right: -offset,
          bottom: -offset,
          backgroundColor: colors.border,
        }}
      />
      {children}
    </View>
  )
}
