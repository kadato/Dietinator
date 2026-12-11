import { memo } from "react"
import { View, Text, StyleSheet } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useTheme } from "@/hooks/useTheme"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { spacing, fonts, borders, radii, type ColorPalette } from "@/theme"
import { chipTint } from "@/theme.helpers"

type MacroRowProps = {
  label: string
  icon: keyof typeof Feather.glyphMap
  value: number
  goal: number
  color: string
  styles: ReturnType<typeof createStyles>
  colors: ColorPalette
}

function MacroRow({ label, icon, value, goal, color, styles, colors }: MacroRowProps) {
  const roundedValue = Math.round(value)
  const roundedGoal = Math.round(goal)
  const remaining = goal > 0 ? Math.max(roundedGoal - roundedValue, 0) : 0
  const over = goal > 0 && roundedValue > roundedGoal ? roundedValue - roundedGoal : 0
  const progress = goal > 0 ? Math.min(value / goal, 1) : 0

  return (
    <View style={styles.row}>
      <View style={styles.rowHeader}>
        <View style={styles.labelGroup}>
          <View style={[styles.iconBox, { borderColor: colors.border, backgroundColor: color }]}>
            <Feather name={icon} size={16} color={colors.onPrimary} />
          </View>
          <Text style={[styles.label, { color }]}>{label}</Text>
        </View>

        <View style={styles.valueGroup}>
          <Text style={[styles.trackedText, { color }]}>
            {Math.round(value)}
            {goal > 0 ? (
              <Text style={styles.goalText}> / {Math.round(goal)}g</Text>
            ) : (
              <Text style={styles.goalText}>g</Text>
            )}
          </Text>

          {goal > 0 ? (
            <View
              style={[
                styles.budgetBadge,
                {
                  backgroundColor: over > 0 ? chipTint(colors.danger) : chipTint(color, 0.22),
                  borderColor: over > 0 ? colors.danger : color,
                },
              ]}
            >
              <Text style={[styles.budgetBadgeText, { color: over > 0 ? colors.danger : color }]}>
                {over > 0 ? `+${Math.round(over)}g over` : `${Math.round(remaining)}g left`}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      <View
        accessible={true}
        accessibilityRole="progressbar"
        accessibilityLabel={`${label} progress`}
        accessibilityValue={
          goal > 0
            ? { min: 0, max: Math.round(goal), now: Math.round(Math.max(0, value)) }
            : undefined
        }
        style={[styles.barBg, { backgroundColor: chipTint(color, 0.18) }]}
      >
        <View
          style={[
            styles.barFill,
            {
              width: `${goal > 0 ? progress * 100 : 0}%`,
              backgroundColor: over > 0 ? colors.danger : color,
            },
          ]}
        />
      </View>
      {over > 0 ? (
        <Text
          style={{
            fontSize: 13,
            fontFamily: fonts.mono,
            letterSpacing: 0.3,
            color: colors.textMuted,
            marginTop: 2,
          }}
        >
          Adjust tomorrow
        </Text>
      ) : null}
    </View>
  )
}

type Props = {
  protein: number
  carbs: number
  fat: number
  proteinGoal: number
  carbsGoal: number
  fatGoal: number
}

export const MacroBar = memo(function MacroBar({
  protein,
  carbs,
  fat,
  proteinGoal,
  carbsGoal,
  fatGoal,
}: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)

  return (
    <View style={styles.container}>
      <MacroRow
        label="Protein"
        icon="zap"
        value={protein}
        goal={proteinGoal}
        color={colors.breakfast}
        styles={styles}
        colors={colors}
      />
      <MacroRow
        label="Carbs"
        icon="box"
        value={carbs}
        goal={carbsGoal}
        color={colors.lunch}
        styles={styles}
        colors={colors}
      />
      <MacroRow
        label="Fat"
        icon="droplet"
        value={fat}
        goal={fatGoal}
        color={colors.dinner}
        styles={styles}
        colors={colors}
      />
    </View>
  )
})

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      gap: 14,
      borderTopWidth: borders.width,
      borderTopColor: colors.border,
      marginTop: spacing.sm,
      borderRadius: radii.none,
      boxShadow: "none",
      elevation: 0,
    },
    row: {
      gap: 8,
      borderRadius: radii.none,
      minHeight: 52,
      justifyContent: "center",
    },
    rowHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      minHeight: 36,
      gap: 8,
    },
    labelGroup: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 36,
    },
    iconBox: {
      width: 32,
      height: 32,
      borderRadius: radii.none,
      borderWidth: borders.width,
      alignItems: "center",
      justifyContent: "center",
      boxShadow: "none",
      elevation: 0,
    },
    label: {
      fontSize: 14,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    valueGroup: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flexShrink: 1,
      flexWrap: "wrap",
      justifyContent: "flex-end",
    },
    trackedText: {
      fontSize: 16,
      fontWeight: "800",
      color: colors.text,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    goalText: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    budgetBadge: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.none,
      borderWidth: borders.width,
      boxShadow: "none",
      elevation: 0,
      minHeight: 32,
      alignItems: "center",
      justifyContent: "center",
    },
    budgetBadgeText: {
      fontSize: 13,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    barBg: {
      height: 14,
      backgroundColor: colors.surfaceAlt,
      borderRadius: radii.none,
      overflow: "hidden",
      borderWidth: borders.width,
      borderColor: colors.border,
      boxShadow: "none",
      elevation: 0,
    },
    barFill: {
      height: "100%",
      borderRadius: radii.none,
      // Saturated fill with a subtle top highlight for luminance separation
      // beyond hue alone (helps deuteranopia/protanopia).
      borderTopWidth: borders.width,
      borderTopColor: "rgba(255,255,255,0.22)",
    },
  })
