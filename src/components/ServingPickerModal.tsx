import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Fab } from "@/components/Fab"
import { FabCluster } from "@/components/FabCluster"
import { ModalHeader } from "@/components/ModalHeader"
import { useEscapeToClose } from "@/hooks/useEscapeToClose"
import { useLayout } from "@/hooks/useLayout"
import { useTheme } from "@/hooks/useTheme"
import { formatServingOption, servingOptionKey } from "@/utils/food-display"
import type { FoodServing } from "@/types"
import { fonts, borders, radii, plateShadow } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

type Props = {
  visible: boolean
  /** Food name, shown as the dialog title. */
  title: string
  options: FoodServing[]
  baseUnit: string
  selected: FoodServing | null
  /** Optional trailing value for an option, for example its calories. */
  detailFor?: (option: FoodServing) => string | null
  onSelect: (option: FoodServing) => void
  onClose: () => void
}

/**
 * Portion picker for one meal ingredient. Named presets such as "1 medium",
 * "cup", or "slice" land here instead of forcing the user to convert grams
 * in their head. Selecting an option applies it and closes the sheet.
 */
export function ServingPickerModal({
  visible,
  title,
  options,
  baseUnit,
  selected,
  detailFor,
  onSelect,
  onClose,
}: Props) {
  useEscapeToClose(visible, onClose)
  const { colors } = useTheme()
  const { isMedium } = useLayout()
  const insets = useSafeAreaInsets()
  const safeBottom = insets.bottom
  const selectedKey = selected ? servingOptionKey(selected) : null

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={[
          styles.backdrop,
          {
            justifyContent: isMedium ? "center" : "flex-end",
            paddingBottom: isMedium ? 24 : safeBottom + 84,
          },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss serving picker"
        />
        <Box
          accessibilityViewIsModal={true}
          className="w-full max-w-[420px] self-center overflow-hidden rounded-none"
          style={{
            ...plateShadow(colors),
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: colors.surface,
            maxHeight: "78%",
          }}
        >
          <ModalHeader icon="pie-chart" accent={colors.primary} title={title} subtitle="Serving" />
          <ScrollView
            style={{ flexGrow: 0, flexShrink: 1 }}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
          >
            {options.map((option) => {
              const key = servingOptionKey(option)
              const isSelected = key === selectedKey
              const detail = detailFor?.(option)
              return (
                <Pressable
                  key={key}
                  onPress={() => onSelect(option)}
                  style={[
                    styles.row,
                    {
                      borderWidth: borders.width,
                      borderColor: isSelected ? colors.primary : colors.border,
                      borderRadius: radii.none,
                      backgroundColor: isSelected ? `${colors.primary}14` : colors.surface,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Serving: ${formatServingOption(option, baseUnit)}`}
                  accessibilityState={{ selected: isSelected }}
                >
                  <Box className="min-w-0 flex-1">
                    <Text
                      size="md"
                      bold
                      numberOfLines={1}
                      style={{
                        fontFamily: fonts.mono,
                        textTransform: "uppercase",
                        letterSpacing: 0.04,
                        color: colors.text,
                      }}
                    >
                      {formatServingOption(option, baseUnit)}
                    </Text>
                    {detail ? (
                      <Text
                        size="xs"
                        numberOfLines={1}
                        style={{
                          marginTop: 2,
                          fontFamily: fonts.mono,
                          color: colors.textMuted,
                        }}
                      >
                        {detail}
                      </Text>
                    ) : null}
                  </Box>
                  {isSelected ? <Feather name="check" size={18} color={colors.primary} /> : null}
                </Pressable>
              )
            })}
          </ScrollView>
        </Box>

        <FabCluster
          bottomOffset={safeBottom + 16}
          left={<Fab tone="surface" icon="x" onPress={onClose} accessibilityLabel="Close" />}
        />
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  list: {
    padding: 16,
    gap: 8,
  },
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
})
