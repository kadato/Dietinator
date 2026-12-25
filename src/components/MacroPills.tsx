import { memo } from "react"
import { View, Text, StyleSheet } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useTheme } from "@/hooks/useTheme"
import { fonts, borders, radii, chipTint } from "@/theme"
import { formatMacro } from "@/utils/format"
import { computeMacroRatios } from "@/utils/nutrients"

type Props = {
  protein: number
  carbs: number
  fat: number
  variant?: "compact" | "card"
  size?: "xs" | "sm"
}

export const MacroPills = memo(function MacroPills({
  protein,
  carbs,
  fat,
  variant = "compact",
  size = "sm",
}: Props) {
  const { colors } = useTheme()

  const p = Math.max(protein, 0)
  const c = Math.max(carbs, 0)
  const f = Math.max(fat, 0)

  const { proteinPct: pPct, carbsPct: cPct, fatPct: fPct } = computeMacroRatios(p, c, f)

  const maxPct = Math.max(pPct, cPct, fPct)
  const isDominant = (pct: number) => pct === maxPct && maxPct > 35

  if (variant === "card") {
    const cards = [
      { label: "Protein", icon: "zap" as const, accent: colors.breakfast, value: p, pct: pPct },
      { label: "Carbs", icon: "box" as const, accent: colors.lunch, value: c, pct: cPct },
      { label: "Fat", icon: "droplet" as const, accent: colors.dinner, value: f, pct: fPct },
    ]

    return (
      <View style={styles.cardContainer}>
        {cards.map((card) => {
          const dominant = isDominant(card.pct)
          return (
            <View
              key={card.label}
              style={[
                styles.cardItem,
                dominant ? styles.cardItemDominant : styles.cardItemNormal,
                {
                  backgroundColor: chipTint(card.accent, dominant ? 0.16 : 0.1),
                  borderColor: dominant ? card.accent : chipTint(card.accent, 0.4),
                },
              ]}
            >
              <View style={styles.cardHeader}>
                <View
                  style={[
                    styles.cardIconBox,
                    dominant && styles.cardIconBoxDominant,
                    {
                      backgroundColor: chipTint(card.accent, dominant ? 0.24 : 0.16),
                      borderColor: chipTint(card.accent, dominant ? 0.6 : 0.35),
                    },
                  ]}
                >
                  <Feather
                    name={card.icon}
                    size={dominant ? 14 : 12}
                    color={card.accent}
                    aria-hidden
                  />
                </View>
                <Text style={[styles.cardLabel, { color: card.accent }]}>{card.label}</Text>
              </View>
              {dominant ? (
                <View style={styles.cardValueCol}>
                  <Text style={[styles.cardGramsDominant, { color: card.accent }]}>
                    {formatMacro(card.value)}g
                  </Text>
                  <Text style={[styles.cardPctDominant, { color: card.accent }]}>
                    ({card.pct}%)
                  </Text>
                </View>
              ) : (
                <View style={styles.cardValueRow}>
                  <Text style={[styles.cardGrams, { color: card.accent }]}>
                    {formatMacro(card.value)}g
                  </Text>
                  <Text style={[styles.cardPct, { color: card.accent }]}>({card.pct}%)</Text>
                </View>
              )}
            </View>
          )
        })}
      </View>
    )
  }

  const isXs = size === "xs"
  const iconSize = isXs ? 11 : 13

  const pills = [
    { accent: colors.breakfast, icon: "zap" as const, value: p },
    { accent: colors.lunch, icon: "box" as const, value: c },
    { accent: colors.dinner, icon: "droplet" as const, value: f },
  ]

  return (
    <View
      style={styles.pillContainer}
      accessible={true}
      accessibilityLabel={`Protein ${formatMacro(p)}g, Carbs ${formatMacro(c)}g, Fat ${formatMacro(f)}g`}
    >
      {pills.map((pill) => {
        return (
          <View
            key={pill.icon}
            style={[
              styles.pill,
              isXs ? styles.pillXs : styles.pillSm,
              {
                // 0.14 keeps hue text above 4.5:1 contrast in dark themes.
                backgroundColor: chipTint(pill.accent, 0.14),
                borderColor: chipTint(pill.accent, 0.4),
              },
            ]}
          >
            <Feather
              name={pill.icon}
              size={iconSize}
              color={pill.accent}
              style={styles.pillIcon}
              aria-hidden
            />
            <Text
              style={[
                styles.pillText,
                isXs ? styles.pillTextXs : styles.pillTextSm,
                { color: pill.accent },
              ]}
            >
              {formatMacro(pill.value)}g
            </Text>
          </View>
        )
      })}
    </View>
  )
})

const styles = StyleSheet.create({
  pillContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    rowGap: 4,
    flexWrap: "wrap",
    maxWidth: "100%",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: borders.width,
    flexShrink: 0,
    borderRadius: radii.none,
    boxShadow: "none",
    elevation: 0,
  },
  pillXs: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  pillSm: {
    paddingHorizontal: 9,
    paddingVertical: 4.5,
  },
  pillIcon: {
    marginRight: 3.5,
  },
  pillText: {
    fontWeight: "700",
    fontFamily: fonts.mono,
    fontVariant: ["tabular-nums"],
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  pillTextXs: {
    fontSize: 11,
    lineHeight: 14,
  },
  pillTextSm: {
    fontSize: 12,
    lineHeight: 15,
  },
  cardContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    width: "100%",
    paddingVertical: 6,
  },
  cardItem: {
    borderRadius: radii.none,
    boxShadow: "none",
    elevation: 0,
    justifyContent: "space-between",
  },
  cardItemNormal: {
    flex: 1,
    borderWidth: borders.widthThin,
    paddingHorizontal: 7,
    paddingVertical: 8,
    minHeight: 56,
  },
  cardItemDominant: {
    flex: 1.45,
    borderWidth: borders.width,
    paddingHorizontal: 9,
    paddingVertical: 12,
    minHeight: 74,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 4,
  },
  cardIconBox: {
    width: 18,
    height: 18,
    borderRadius: radii.none,
    borderWidth: borders.widthThin,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "none",
    elevation: 0,
  },
  cardIconBoxDominant: {
    width: 22,
    height: 22,
    borderWidth: borders.width,
  },
  cardLabel: {
    fontSize: 11,
    fontWeight: "700",
    fontFamily: fonts.mono,
    fontVariant: ["tabular-nums"],
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  cardValueCol: {
    flexDirection: "column",
    gap: 1,
  },
  cardValueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 3,
    flexWrap: "wrap",
  },
  cardGrams: {
    fontSize: 14,
    fontWeight: "700",
    fontFamily: fonts.mono,
    fontVariant: ["tabular-nums"],
    textTransform: "uppercase",
    letterSpacing: 0.2,
  },
  cardPct: {
    fontSize: 11,
    fontWeight: "600",
    fontFamily: fonts.mono,
    fontVariant: ["tabular-nums"],
    textTransform: "uppercase",
    letterSpacing: 0.2,
    opacity: 0.9,
  },
  cardGramsDominant: {
    fontSize: 17,
    fontWeight: "800",
    fontFamily: fonts.mono,
    fontVariant: ["tabular-nums"],
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  cardPctDominant: {
    fontSize: 12,
    fontWeight: "700",
    fontFamily: fonts.mono,
    fontVariant: ["tabular-nums"],
    textTransform: "uppercase",
    letterSpacing: 0.3,
    opacity: 0.9,
  },
})
