import React, { useMemo } from "react"
import { Pressable, StyleSheet, TextInput, View } from "react-native"
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons"
import { Plate } from "@/components/Plate"
import { Text } from "@ui/text"
import { borders, fonts, plateShadow, radii, spacing, type ColorPalette } from "@/theme"

type DockKey = "back" | "search" | "scan"

type LogDockProps = {
  colors: ColorPalette
  bottomOffset: number
  accent: string
  compact?: boolean
  searchOpen: boolean
  query: string
  onQueryChange: (text: string) => void
  searchInputRef: React.RefObject<TextInput | null>
  searchPlaceholder: string
  searchFabLabel: string
  onBack: () => void
  onOpenSearch: () => void
  onCloseSearch: () => void
  onScan: () => void
  scanIconColor: string
  pressedDock?: DockKey | null
  onPressedDockChange?: (key: DockKey | null) => void
  onSave?: () => void
  saving?: boolean
}

export function LogDock({
  colors,
  bottomOffset,
  accent,
  compact = false,
  searchOpen,
  query,
  onQueryChange,
  searchInputRef,
  searchPlaceholder,
  searchFabLabel,
  onBack,
  onOpenSearch,
  onCloseSearch,
  onScan,
  scanIconColor,
  pressedDock = null,
  onPressedDockChange,
  onSave,
  saving = false,
}: LogDockProps) {
  const styles = useMemo(() => createStyles(colors, compact), [colors, compact])
  const pressedTransform = { transform: [{ translateX: 3 }, { translateY: 3 }] }
  const pressIn = (key: DockKey) => () => onPressedDockChange?.(key)
  const pressOut = () => onPressedDockChange?.(null)

  const showSideKeys = !(searchOpen && compact)

  return (
    <View style={[styles.bottomCluster, { bottom: bottomOffset }]} pointerEvents="box-none">
      {showSideKeys ? (
        <Plate style={{ flexShrink: 0 }}>
          <Pressable
            onPress={onBack}
            onPressIn={pressIn("back")}
            onPressOut={pressOut}
            style={[styles.dockIconBtn, pressedDock === "back" && pressedTransform]}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Feather name="arrow-left" size={22} color={colors.text} />
          </Pressable>
        </Plate>
      ) : null}
      {searchOpen ? (
        <View style={[styles.searchExpanded, { borderColor: accent }, plateShadow(colors)]}>
          <Pressable
            onPress={onCloseSearch}
            style={styles.searchCollapse}
            accessibilityRole="button"
            accessibilityLabel="Close search"
          >
            <Feather name="chevron-down" size={22} color={colors.textMuted} />
          </Pressable>
          <TextInput
            ref={searchInputRef}
            style={styles.searchInput}
            // Borderless field inside the bordered container: focus draws
            // on the container via .logmeal-search-input in global.css.
            className="logmeal-search-input"
            placeholder={searchPlaceholder}
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={onQueryChange}
            autoCorrect={false}
            autoFocus
            returnKeyType="search"
            enterKeyHint="search"
            onSubmitEditing={() => searchInputRef.current?.blur()}
            accessibilityLabel={searchPlaceholder}
          />
          {query.length > 0 ? (
            <Pressable
              style={styles.searchClear}
              onPress={() => {
                onQueryChange("")
                searchInputRef.current?.focus()
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <Feather name="x-circle" size={20} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Plate style={{ flex: 1, minWidth: 0 }}>
          <Pressable
            onPress={onOpenSearch}
            onPressIn={pressIn("search")}
            onPressOut={pressOut}
            style={[styles.searchFab, pressedDock === "search" && pressedTransform]}
            accessibilityRole="button"
            accessibilityLabel={searchFabLabel}
          >
            <Feather name="search" size={compact ? 18 : 20} color={colors.textMuted} />
            <Text style={styles.searchFabText} numberOfLines={1}>
              {searchFabLabel}
            </Text>
          </Pressable>
        </Plate>
      )}
      {showSideKeys ? (
        <Plate style={{ flexShrink: 0 }}>
          <Pressable
            onPress={onScan}
            onPressIn={pressIn("scan")}
            onPressOut={pressOut}
            style={[
              styles.dockIconBtn,
              styles.dockScanBtn,
              pressedDock === "scan" && pressedTransform,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Scan barcode"
          >
            <MaterialCommunityIcons name="barcode-scan" size={24} color={scanIconColor} />
          </Pressable>
        </Plate>
      ) : null}
      {onSave ? (
        <Plate style={{ flexShrink: 0 }} offset={saving ? 0 : 3}>
          <Pressable
            onPress={onSave}
            disabled={saving}
            style={[styles.dockIconBtn, styles.dockSaveBtn, saving && styles.dockSaveBtnDisabled]}
            accessibilityRole="button"
            accessibilityLabel={saving ? "Saving meal" : "Save meal"}
            accessibilityState={{ disabled: saving }}
          >
            <Feather name="check" size={22} color={colors.onPrimary} />
          </Pressable>
        </Plate>
      ) : null}
    </View>
  )
}

const createStyles = (colors: ColorPalette, compact: boolean) =>
  StyleSheet.create({
    bottomCluster: {
      position: "absolute",
      left: compact ? spacing.sm + 4 : spacing.md,
      right: compact ? spacing.sm + 4 : spacing.md,
      flexDirection: "row",
      alignItems: "center",
      gap: compact ? 6 : spacing.sm,
      zIndex: 10,
      elevation: 0,
    },
    searchFab: {
      flex: 1,
      minWidth: 0,
      minHeight: compact ? 48 : 56,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: compact ? "center" : undefined,
      gap: compact ? 6 : spacing.sm,
      paddingHorizontal: compact ? 10 : spacing.md,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: compact ? colors.surfaceAlt : colors.surface,
    },
    searchFabText: {
      flex: 1,
      minWidth: 0,
      fontSize: compact ? 13 : 14,
      fontWeight: "600",
      fontFamily: fonts.mono,
      letterSpacing: compact ? 0.3 : 0.4,
      color: colors.textMuted,
    },
    searchExpanded: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      minHeight: compact ? 48 : 56,
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      paddingLeft: 2,
      paddingRight: 2,
      gap: 2,
    },
    searchCollapse: {
      width: 44,
      height: compact ? 44 : 48,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      backgroundColor: "transparent",
      borderWidth: 0,
      paddingVertical: compact ? 10 : 12,
      fontSize: 15,
      fontWeight: "700",
      fontFamily: fonts.mono,
      letterSpacing: 0.4,
      color: colors.text,
    },
    searchClear: {
      width: 44,
      height: compact ? 44 : 48,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    dockIconBtn: {
      width: compact ? 48 : 56,
      height: compact ? 48 : 56,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: compact ? colors.surfaceAlt : colors.surface,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    dockScanBtn: compact
      ? { backgroundColor: colors.primary, borderColor: colors.primary }
      : { backgroundColor: colors.volt ?? colors.warning, borderColor: colors.border },
    dockSaveBtn: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    dockSaveBtnDisabled: {
      opacity: 0.5,
    },
  })
