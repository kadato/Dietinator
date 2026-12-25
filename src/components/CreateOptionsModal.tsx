import { Modal, Pressable, StyleSheet, View } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { ModalHeader } from "@/components/ModalHeader"
import { IconWell } from "@/components/IconWell"
import { createModalShellStyles, MODAL_FAB_SPACE } from "@/components/modal-shell"
import { useEscapeToClose } from "@/hooks/useEscapeToClose"
import { Fab } from "@/components/Fab"
import { FabCluster } from "@/components/FabCluster"
import type { ColorPalette } from "@/theme"
import type { MealType } from "@/types"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { fonts, borders, radii } from "@/theme"

type CreateOptionId = "quick-add" | "manual-food" | "meal"

type CreateOption = {
  id: CreateOptionId
  title: string
  description: string
  icon: keyof typeof Feather.glyphMap
}

const OPTIONS: CreateOption[] = [
  {
    id: "quick-add",
    title: "Quick Add",
    description: "Log calories, no item saved",
    icon: "zap",
  },
  {
    id: "manual-food",
    title: "New food",
    description: "Single item without barcode",
    icon: "package",
  },
  {
    id: "meal",
    title: "New meal",
    description: "Foods you eat together",
    icon: "shopping-bag",
  },
]

const OPTION_COLOR_KEYS: Record<CreateOptionId, "warning" | "lunch" | "primary"> = {
  "quick-add": "warning",
  "manual-food": "lunch",
  meal: "primary",
}

function optionColor(id: CreateOptionId, colors: ColorPalette): string {
  return colors[OPTION_COLOR_KEYS[id]]
}

type Props = {
  visible: boolean
  mealType: MealType
  date: string
  onClose: () => void
}

export function CreateOptionsModal({ visible, mealType, date, onClose }: Props) {
  useEscapeToClose(visible, onClose)
  const router = useRouter()
  const { colors } = useTheme()
  const shell = createModalShellStyles(colors)
  const { isMedium } = useLayout()
  const insets = useSafeAreaInsets()

  const onSelect = (option: CreateOption) => {
    onClose()
    switch (option.id) {
      case "meal":
        router.push({ pathname: "/meal-builder" })
        break
      case "manual-food":
      case "quick-add":
        router.push({
          pathname: "/manual-entry",
          params: { meal: mealType, date, quickAdd: option.id === "quick-add" ? "1" : "0" },
        })
        break
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={shell.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss options"
        />
        <View
          style={[
            shell.dialogWrap,
            {
              justifyContent: isMedium ? "center" : "flex-end",
              paddingBottom: isMedium ? 20 : insets.bottom + MODAL_FAB_SPACE,
            },
          ]}
        >
          <Box
            accessibilityViewIsModal={true}
            className="w-full overflow-hidden"
            style={[shell.dialogBox, { maxWidth: 420, borderRadius: radii.none, elevation: 0 }]}
          >
            <ModalHeader
              icon="plus"
              accent={colors[mealType]}
              title="Create"
              subtitle="What would you like to log or create?"
            />
            <View style={{ padding: 16 }}>
              <Box className="gap-2.5">
                {OPTIONS.map((option) => {
                  const tint = optionColor(option.id, colors)
                  return (
                    <Pressable
                      key={option.id}
                      onPress={() => onSelect(option)}
                      accessibilityRole="button"
                      // No aria-label: the visible title + description is the
                      // accessible name, which satisfies 2.5.3 label-in-name.
                    >
                      <Box
                        className="flex-row items-center gap-3.5 rounded-none border p-3.5"
                        style={{
                          borderWidth: borders.width,
                          borderColor: colors.border,
                          borderRadius: radii.none,
                          backgroundColor: colors.surface,
                          boxShadow: "none",
                          elevation: 0,
                        }}
                      >
                        <IconWell icon={option.icon} accent={tint} size={44} />
                        <Box className="flex-1">
                          <Text
                            size="md"
                            bold
                            style={{
                              color: colors.text,
                              fontFamily: fonts.mono,
                              textTransform: "uppercase",
                              letterSpacing: 0.4,
                            }}
                          >
                            {option.title}
                          </Text>
                          <Text
                            size="xs"
                            className="mt-0.5 leading-4"
                            style={{
                              color: colors.textMuted,
                              fontFamily: fonts.mono,
                              fontVariant: ["tabular-nums"],
                            }}
                          >
                            {option.description}
                          </Text>
                        </Box>
                        <Feather name="chevron-right" size={16} color={colors.textMuted} />
                      </Box>
                    </Pressable>
                  )
                })}
              </Box>
            </View>
          </Box>
        </View>

        <FabCluster
          bottomOffset={insets.bottom + 16}
          left={
            <Fab
              icon="x"
              tone="surface"
              onPress={onClose}
              accessibilityLabel="Close create options"
            />
          }
        />
      </View>
    </Modal>
  )
}
