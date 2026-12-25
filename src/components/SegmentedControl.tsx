import { Pressable, View } from "react-native"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { fonts, borders, radii } from "@/theme"
import { Plate } from "@/components/Plate"
import { Text } from "@ui/text"

type Option<T extends string> = { value: T; label: string }

type Props<T extends string> = {
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
  accentColor?: string
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  accentColor,
}: Props<T>) {
  const { colors } = useTheme()
  const { width } = useLayout()
  const narrow = width < 360
  const accent = accentColor ?? colors.primary

  // Separated keys, never one strip: each option is its own bordered key on
  // its own 4px plate with an 8px gap, matching the date bar and nav keys.
  return (
    <View className="flex-row gap-2">
      {options.map((option) => {
        const active = option.value === value
        return (
          <Plate key={option.value} style={{ flex: 1 }}>
            <Pressable
              className={`min-w-0 items-center ${narrow ? "px-1" : "px-2"}`}
              style={{
                width: "100%",
                backgroundColor: active ? accent : colors.surface,
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
                // Fixed 48 height, not minHeight: stacked SettingsRows stretch
                // children vertically, which inflated segments to row height.
                // Do not use flex: 1 here. In an auto-height row, flex
                // overrides the height on Android and collapses the control
                // to zero.
                height: 48,
                justifyContent: "center",
              }}
              onPress={() => onChange(option.value)}
              hitSlop={2}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: active }}
            >
              <Text
                size="sm"
                bold
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={{
                  color: active ? colors.onPrimary : colors.textMuted,
                  fontFamily: fonts.mono,
                  fontVariant: ["tabular-nums"],
                  textTransform: "uppercase",
                  letterSpacing: narrow ? 0.1 : 0.4,
                  fontSize: narrow ? 11 : 12,
                  textAlign: "center",
                  // No explicit lineHeight: numeric values serialize as CSS
                  // multipliers on web (12 => 144px box). Normal metrics
                  // center cleanly inside the fixed 48 segment.
                }}
              >
                {option.label}
              </Text>
            </Pressable>
          </Plate>
        )
      })}
    </View>
  )
}
