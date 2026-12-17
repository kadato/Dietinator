import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePressedState } from "@/hooks/usePressedState"
import { View, Text, StyleSheet, Pressable, ScrollView, Keyboard, TextInput } from "react-native"
import { useKeyboardInset } from "@/hooks/useKeyboardVisible"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { Stack, useLocalSearchParams, useNavigation } from "expo-router"
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons"
import { getDiaryEntriesForDate, logFood, updateDiaryEntry } from "@/services/diary"
import { getFoodRemote, isUsableCacheRow } from "@/services/yazio/foods"
import {
  cachedToSearchResult,
  getCachedFoodById,
  getFoodById,
  getIsFavorite,
  toggleFavorite,
} from "@/db/food-cache"
import { getDiaryEntryById } from "@/db/diary"
import type { DiaryEntry, FoodServing, MealType, SearchFoodResult } from "@/types"
import {
  isBaseUnitServingLabel,
  isPerGramNutrients,
  normalizePerGramFood,
  nutrientsForAmount,
  sumNutrients,
} from "@/utils/nutrients"
import {
  formatNutrientsServingLabel,
  formatServingOption,
  displayUnit,
  getPortionSummary,
  formatUnitName,
  isCountableUnit,
  formatFoodAmount,
  resolveServingOption,
  servingOptionKey,
  servingOptionsFor,
} from "@/utils/food-display"
import { routeParam } from "@/utils/route"
import { formatDisplayDate, toDateKey } from "@/utils/date"
import { confirmAction } from "@/utils/confirm"
import { DailyImpactCard } from "@/components/DailyImpactCard"
import { NutritionFactsCard } from "@/components/NutritionFactsCard"
import { DatePickerModal } from "@/components/DatePickerModal"
import { NumberStepper } from "@/components/NumberStepper"
import { PageContainer } from "@/components/PageContainer"
import { ModalContainer } from "@/components/ModalContainer"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { useTheme } from "@/hooks/useTheme"
import { useSafeBack } from "@/hooks/useSafeBack"
import { useApp } from "@/context/AppContext"
import { useLayout } from "@/hooks/useLayout"
import { useToast } from "@/context/ToastContext"
import {
  spacing,
  fonts,
  type ColorPalette,
  borders,
  radii,
  voltOf,
  onVoltOf,
  plateShadow,
} from "@/theme"
import { Plate } from "@/components/Plate"
import { MEAL_LABELS, MEAL_TYPES, MEAL_ICONS } from "@/utils/meals"
import { IconWell } from "@/components/IconWell"

/**
 * Resolve a product for the add-food screen. Renders instantly from any
 * cached row, with per-gram search rows normalized for display, and patches
 * in the real product detail when the network answers, so the nutrition
 * preview never waits for YAZIO when the food has been seen before.
 *
 * `needsRefresh` is true for rows that must be replaced by a fresh fetch:
 * search rows (per-gram data, no serving options), legacy rows written before
 * the source marker existed, and any row whose stored data is ambiguous.
 * The caller then refreshes in the background and swaps the screen over.
 */
async function resolveFoodForDisplay(
  productId: string,
  cancelled: boolean,
): Promise<{
  food: SearchFoodResult
  favorite: boolean
  needsRefresh: boolean
  /** Base-unit amount logged the last time this food was consumed. */
  lastAmount: number | null
} | null> {
  const cachedRow = await getCachedFoodById(productId)
  if (!cancelled && cachedRow) {
    const cachedFood = cachedToSearchResult(cachedRow)
    if (cachedFood) {
      // Search rows written before the per-100 normalization are still per
      // gram. Today's search rows already hold per-100 values, so normalizing
      // them again would multiply the calories by 100. Detect the legacy
      // shape instead of trusting the source marker alone.
      const needsNormalization =
        cachedRow.source !== "detail" &&
        isPerGramNutrients(
          cachedFood.nutrients,
          cachedFood.base_unit || "g",
          cachedFood.serving.serving_quantity,
        )
      const display = needsNormalization ? normalizePerGramFood(cachedFood) : cachedFood
      return {
        food: { ...display },
        favorite: cachedRow.is_favorite === 1,
        needsRefresh: !isUsableCacheRow(cachedRow, cachedFood),
        lastAmount: cachedRow.last_amount,
      }
    }
  }

  const resolved = (await getFoodRemote(productId)) ?? (await getFoodById(productId))
  if (!resolved) return null
  const initialServing = resolved.servings?.[0] ?? resolved.serving
  return {
    food: {
      ...resolved,
      serving: resolveServingOption(
        resolved.nutrients,
        resolved.serving,
        resolved.base_unit || "g",
        initialServing,
      ),
    },
    favorite: await getIsFavorite(resolved.product_id),
    needsRefresh: false,
    lastAmount: null,
  }
}

/** Fresh product detail (with named serving options) for the background patch-in. */
async function resolveFoodFresh(
  productId: string,
  cancelled: boolean,
): Promise<SearchFoodResult | null> {
  const fresh = await getFoodRemote(productId)
  if (!fresh || cancelled) return null
  const initialServing = fresh.servings?.[0] ?? fresh.serving
  return {
    ...fresh,
    serving: resolveServingOption(
      fresh.nutrients,
      fresh.serving,
      fresh.base_unit || "g",
      initialServing,
    ),
  }
}

export default function AddFoodScreen() {
  const safeBack = useSafeBack()
  const navigation = useNavigation()
  const styles = useThemedStyles(createStyles)
  const { colors } = useTheme()
  const { isWide } = useLayout()
  const { showError, showWarning } = useToast()
  const insets = useSafeAreaInsets()
  const { inset: keyboardInset, isKeyboardVisible, onRootLayout } = useKeyboardInset()
  const params = useLocalSearchParams<{
    meal: string
    date: string
    productId?: string
    entryId?: string
  }>()

  const mealType = (routeParam(params.meal) ?? "lunch") as MealType
  const date = routeParam(params.date) ?? toDateKey()
  const productId = routeParam(params.productId)
  const entryId = routeParam(params.entryId)
  const isEditing = Boolean(entryId)
  const { settings } = useApp()
  const [food, setFood] = useState<SearchFoodResult | null>(null)
  const [loadingFood, setLoadingFood] = useState(Boolean(productId) || Boolean(entryId))
  const [isFavorite, setIsFavorite] = useState(false)
  const [amount, setAmount] = useState("")
  const [saving, setSaving] = useState(false)
  const [draftDirty, setDraftDirty] = useState(false)
  const dockBackPress = usePressedState()
  const dockSavePress = usePressedState()
  const [favoriteToggling, setFavoriteToggling] = useState(false)
  const [selectedMeal, setSelectedMeal] = useState<MealType>(mealType)
  const [entryDate, setEntryDate] = useState(date)
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [note, setNote] = useState("")
  const [dayEntries, setDayEntries] = useState<DiaryEntry[]>([])
  // True once the user edits the amount. Background detail patches must not
  // clobber a typed or history-prefilled portion.
  const amountTouched = useRef(false)
  // Synchronous save flag, same as manual-entry. Route removal during save
  // must bypass the discard guard.
  const savingRef = useRef(false)
  const isDirty = draftDirty && !saving

  // Disable the iOS sheet swipe while edits are unsaved. The beforeRemove
  // guard below covers the back button and system back on every platform.
  const gestureOptions = useMemo(() => ({ gestureEnabled: !isDirty }), [isDirty])

  useEffect(() => {
    const unsub = navigation.addListener("beforeRemove", (e) => {
      if (savingRef.current || !isDirty) return
      e.preventDefault()
      confirmAction({
        title: "Discard changes?",
        message: "This food has unsaved edits. Discard them and go back?",
        confirmLabel: "Discard",
        onConfirm: () => navigation.dispatch(e.data.action),
      })
    })
    return unsub
  }, [navigation, isDirty])

  useEffect(() => {
    let cancelled = false
    const targetDate = entryId ? entryDate : date
    getDiaryEntriesForDate(targetDate, { remote: false })
      .then((entries) => {
        if (!cancelled) {
          setDayEntries(entryId ? entries.filter((e) => e.id !== entryId) : entries)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [date, entryDate, entryId])

  const currentDayNutrients = useMemo(() => sumNutrients(dayEntries), [dayEntries])

  useEffect(() => {
    if (!productId && !entryId) {
      safeBack()
    }
  }, [productId, entryId, safeBack])

  // Edit mode: load the existing entry and resolve its food (cache, then remote).
  useEffect(() => {
    if (!entryId) return
    let cancelled = false
    ;(async () => {
      setLoadingFood(true)
      try {
        const entry = await getDiaryEntryById(entryId)
        if (!entry) {
          showError(new Error("Entry not found."), "Entry not found. It may have been deleted.")
          safeBack()
          return
        }
        setSelectedMeal(entry.meal_type)
        setEntryDate(entry.date)
        setAmount(String(entry.amount))
        setNote(entry.note ?? "")
        if (!entry.food_id) {
          // Manual entries have no product, so treat stored totals as the base.
          const nutrients = {
            kcal: entry.kcal,
            protein: entry.protein,
            carbs: entry.carbs,
            fat: entry.fat,
          }
          const ref = entry.amount > 0 ? entry.amount : 1
          setFood({
            product_id: `manual-${entryId}`,
            name: entry.food_name,
            producer: "",
            nutrients,
            serving: { serving: entry.unit, amount: ref, serving_quantity: ref },
            base_unit: entry.unit,
            is_verified: false,
          })
          setLoadingFood(false)
          return
        }
        const resolved = await resolveFoodForDisplay(entry.food_id, cancelled)
        if (!cancelled && resolved) {
          setFood(resolved.food)
          setIsFavorite(resolved.favorite)
          // Show the cached or search result now. Load full detail in the background.
          setLoadingFood(false)
          if (resolved.needsRefresh) {
            void resolveFoodFresh(entry.food_id, cancelled)
              .then((fresh) => {
                if (!cancelled && fresh) setFood(fresh)
              })
              .catch(() => undefined)
          }
        }
      } catch {
        if (!cancelled) {
          showError(
            new Error("Could not load food details"),
            "Could not load food details. Try again or pick another item.",
          )
        }
      } finally {
        if (!cancelled) setLoadingFood(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [entryId, safeBack, showError])

  // New-entry mode: load product details.
  useEffect(() => {
    if (!productId || entryId) return
    let cancelled = false
    ;(async () => {
      setLoadingFood(true)
      try {
        const resolved = await resolveFoodForDisplay(productId, cancelled)
        if (!cancelled && resolved) {
          setFood(resolved.food)
          // Remember the portion used last time; fall back to the serving default.
          setAmount(
            resolved.lastAmount != null
              ? String(resolved.lastAmount)
              : String(resolved.food.serving.amount),
          )
          setIsFavorite(resolved.favorite)
          // Show the cached or search result now. Load full serving presets in the background.
          setLoadingFood(false)
          if (resolved.needsRefresh) {
            void resolveFoodFresh(productId, cancelled)
              .then((fresh) => {
                if (!cancelled && fresh) {
                  setFood(fresh)
                  // Adopt the detail default only when nothing was prefilled or typed.
                  if (!amountTouched.current && resolved.lastAmount == null) {
                    setAmount(String(fresh.serving.amount))
                  }
                }
              })
              .catch(() => undefined)
          }
        }
      } catch {
        if (!cancelled) {
          showError(
            new Error("Could not load food details"),
            "Could not load food details. Try again or pick another item.",
          )
        }
      } finally {
        if (!cancelled) setLoadingFood(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [productId, entryId, showError])

  const servingOptions = useMemo((): FoodServing[] => {
    if (!food) return []
    // g/ml foods must always offer the 100 g/ml baseline alongside named
    // presets (whole, each, cup, ...), even for cache rows written before
    // the baseline was backfilled. Duplicate serving entries (same name and
    // amount) are dropped so every chip maps to a distinct amount.
    return servingOptionsFor(food.servings, food.base_unit || "g", food.serving)
  }, [food])

  const preview = useMemo(() => {
    if (!food) return null
    const amt = Number(amount) || 0
    if (amt <= 0) return null
    return nutrientsForAmount(food.nutrients, food.serving, amt, food.base_unit)
  }, [food, amount])

  const portionSummary = useMemo(() => {
    if (!food) return null
    return getPortionSummary(food, Number(amount) || 0)
  }, [food, amount])

  /**
   * Stepper step follows the selected serving. A named portion such as
   * "1 medium (118g)" steps whole portions, so every press adds the same
   * per-portion value, 118, 236, 354. Plain g or ml servings step 10,
   * countable base units such as each step 1.
   */
  const stepperStep = useMemo(() => {
    const baseUnit = food?.base_unit || "g"
    if (!(baseUnit === "g" || baseUnit === "ml")) return 1
    const name = food?.serving.serving ?? ""
    if (name && !isBaseUnitServingLabel(name, baseUnit)) {
      return food?.serving.amount || 10
    }
    return 10
  }, [food])

  const selectServing = useCallback(
    (option: FoodServing) => {
      if (!food) return
      const nextServing = resolveServingOption(
        food.nutrients,
        food.serving,
        food.base_unit || "g",
        option,
      )
      const changed =
        servingOptionKey(food.serving) !== servingOptionKey(nextServing) ||
        String(option.amount) !== amount
      setFood({ ...food, serving: nextServing })
      setAmount(String(option.amount))
      if (changed) setDraftDirty(true)
    },
    [amount, food],
  )

  const handleToggleFavorite = async () => {
    if (!food || !productId || favoriteToggling) return
    setFavoriteToggling(true)
    try {
      const next = await toggleFavorite(productId, food)
      setIsFavorite(next)
    } catch (error) {
      showError(error, "Could not update favorite.")
    } finally {
      setFavoriteToggling(false)
    }
  }

  const handleSave = async () => {
    Keyboard.dismiss()
    if (saving || savingRef.current) return
    if (!food) return
    const amt = Number(amount)
    if (!amt || amt <= 0) {
      showWarning("Enter a positive amount.", "Invalid amount")
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      if (isEditing && entryId) {
        await updateDiaryEntry({
          id: entryId,
          amount: amt,
          mealType: selectedMeal,
          date: entryDate,
          note,
        })
      } else {
        let resolved = food
        if (!resolved.nutrients.kcal && productId) {
          const remote = await getFoodRemote(productId)
          if (remote) resolved = remote
        }
        await logFood({ date, mealType: selectedMeal, food: resolved, amount: amt, note })
      }
      safeBack()
    } catch (error) {
      savingRef.current = false
      showError(error, "Could not save entry.")
    } finally {
      setSaving(false)
    }
  }

  if (loadingFood) {
    return (
      <View style={styles.center}>
        <PageContainer variant="narrow" contentStyle={styles.centerContent}>
          <LoadingSpinner size={32} />
        </PageContainer>
      </View>
    )
  }

  if (!food) {
    return (
      <View style={styles.center}>
        <PageContainer variant="narrow" contentStyle={styles.centerContent}>
          <IconWell icon="cloud-off" accent={colors.danger} size={56} tone="tint" plated />
          <Text style={styles.loadingText}>Could not load this food.</Text>
          {productId || entryId ? (
            <Plate>
              <Pressable
                onPress={() => safeBack()}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                style={styles.linkBtn}
              >
                <Text style={styles.link}>Go back</Text>
              </Pressable>
            </Plate>
          ) : null}
        </PageContainer>
      </View>
    )
  }

  const unit = food.base_unit || "g"
  const selectedServingKey = servingOptionKey(food.serving)

  const TOP_OFFSET = 24
  const safeBottom = insets.bottom
  // The dock already clears `safeBottom` through ModalContainer's padding, so
  // only the part of the keyboard above it moves the dock up.
  const dockBottomMargin = Math.max(0, keyboardInset - safeBottom)

  return (
    <View style={styles.container} onLayout={onRootLayout}>
      <Stack.Screen options={gestureOptions} />
      <ModalContainer maxWidth={560} topOffset={TOP_OFFSET}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingTop: spacing.sm }]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          <PageContainer
            grow={false}
            variant={isWide ? "wide" : "default"}
            contentStyle={isWide ? [styles.page, { maxWidth: 520 }] : styles.page}
          >
            {/* Header: Title, Producer, Date, Favorite, Close */}
            <View style={styles.headerBlock}>
              <View style={styles.titleRow}>
                <IconWell
                  icon={MEAL_ICONS[selectedMeal]}
                  accent={colors[selectedMeal]}
                  size={44}
                  plated
                />
                <View style={styles.titleBlock}>
                  <Text style={styles.title} numberOfLines={2}>
                    {food.name}
                  </Text>
                  {food.producer ? <Text style={styles.producer}>{food.producer}</Text> : null}
                </View>
                {!isEditing ? (
                  <Pressable
                    onPress={handleToggleFavorite}
                    disabled={favoriteToggling}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityLabel={isFavorite ? "Remove from favorites" : "Add to favorites"}
                    accessibilityState={{ disabled: favoriteToggling }}
                    style={{
                      opacity: favoriteToggling ? 0.5 : 1,
                      backgroundColor: isFavorite ? colors.warning : colors.surface,
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      width: 44,
                      height: 44,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: radii.none,
                      ...plateShadow(colors),
                    }}
                  >
                    <MaterialCommunityIcons
                      name={isFavorite ? "star" : "star-outline"}
                      size={24}
                      color={isFavorite ? colors.onWarning : colors.textMuted}
                    />
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.subtitleRow}>
                <Text
                  style={[
                    styles.subtitle,
                    {
                      color: colors[selectedMeal],
                      fontWeight: "800",
                      textTransform: "uppercase",
                      letterSpacing: 0.6,
                    },
                  ]}
                >
                  {MEAL_LABELS[selectedMeal]}
                </Text>
                <Text style={styles.subtitle}>{isEditing ? entryDate : date}</Text>
              </View>
            </View>

            {/* Meal and date selectors (Edit Mode) */}
            {isEditing ? (
              <>
                <View style={styles.mealSection}>
                  <Text style={styles.sectionLabel}>Meal</Text>
                  <View style={styles.mealRow}>
                    {MEAL_TYPES.map((meal) => {
                      const active = meal === selectedMeal
                      return (
                        <Plate key={meal}>
                          <Pressable
                            style={[styles.mealChip, active && styles.mealChipSelected]}
                            onPress={() => {
                              if (meal === selectedMeal) return
                              setSelectedMeal(meal)
                              setDraftDirty(true)
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={MEAL_LABELS[meal]}
                            accessibilityState={{ selected: active }}
                          >
                            <Text
                              style={[styles.mealChipText, active && styles.mealChipTextSelected]}
                            >
                              {MEAL_LABELS[meal]}
                            </Text>
                          </Pressable>
                        </Plate>
                      )
                    })}
                  </View>
                </View>
                <View style={styles.mealSection}>
                  <Text style={styles.sectionLabel}>Date</Text>
                  <Plate style={{ alignSelf: "flex-start" }}>
                    <Pressable
                      style={styles.dateChip}
                      onPress={() => {
                        Keyboard.dismiss()
                        setDatePickerOpen(true)
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Change entry date, currently ${formatDisplayDate(entryDate)}`}
                    >
                      <Feather name="calendar" size={14} color={colors.primary} />
                      <Text style={styles.dateChipText}>{formatDisplayDate(entryDate)}</Text>
                      <Feather name="chevron-right" size={14} color={colors.textMuted} />
                    </Pressable>
                  </Plate>
                </View>
              </>
            ) : null}

            {preview && (
              <View style={styles.nutritionSection}>
                <DailyImpactCard
                  currentDayNutrients={currentDayNutrients}
                  itemNutrients={preview}
                  settings={settings}
                />
                <NutritionFactsCard
                  nutrients={preview}
                  servingLabel={formatNutrientsServingLabel(food, Number(amount) || 0)}
                  baseAmount={Number(amount) || 100}
                  baseUnit={food.base_unit || "g"}
                  variant="compact"
                />
              </View>
            )}

            <View style={styles.noteSection}>
              <Text style={styles.sectionLabel}>Note</Text>
              <Plate>
                <TextInput
                  value={note}
                  onChangeText={(text) => {
                    setNote(text)
                    setDraftDirty(true)
                  }}
                  placeholder="Extra sauce, lunch with Ana…"
                  placeholderTextColor={colors.textMuted}
                  accessibilityLabel="Entry note"
                  multiline
                  numberOfLines={2}
                  maxLength={280}
                  maxFontSizeMultiplier={2}
                  style={styles.noteInput}
                />
              </Plate>
            </View>
          </PageContainer>
        </ScrollView>

        {/* Bottom portion dock: exact amount, serving presets, save. Pinned
            for thumb reach so the primary controls never scroll away.
            When keyboard is open on phone, dynamically lifts above the software keyboard
            so the amount input and save controls remain fully in view. */}
        <View
          style={[
            styles.bottomDock,
            dockBottomMargin > 0 && { marginBottom: dockBottomMargin },
            isKeyboardVisible && styles.bottomDockKeyboard,
          ]}
        >
          <Plate>
            <View style={[styles.portionCard, isKeyboardVisible && styles.portionCardKeyboard]}>
              <View style={styles.portionHeaderRow}>
                <Text style={styles.portionTitle} numberOfLines={1}>
                  Portion and serving
                </Text>
                <View style={styles.headerBadgeGroup}>
                  {isKeyboardVisible ? (
                    <Pressable
                      onPress={() => Keyboard.dismiss()}
                      hitSlop={12}
                      style={styles.keyboardDismissBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Dismiss keyboard"
                    >
                      <Feather name="chevron-down" size={14} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {/* Serving Unit Chips */}
              {servingOptions.length > 0 ? (
                <View style={styles.servingBlock}>
                  <View style={styles.servingRow}>
                    {servingOptions.map((option) => {
                      const key = servingOptionKey(option)
                      const selected = key === selectedServingKey
                      return (
                        <Pressable
                          key={key}
                          style={[styles.chip, selected && styles.chipSelected]}
                          onPress={() => selectServing(option)}
                          accessibilityRole="button"
                          accessibilityLabel={`Serving: ${formatServingOption(option, unit)}`}
                          accessibilityState={{ selected }}
                        >
                          <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                            {formatServingOption(option, unit)}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>
                </View>
              ) : null}

              {/* Amount Stepper Control */}
              <View style={[styles.stepperContainer, isKeyboardVisible && { marginVertical: 0 }]}>
                <View style={styles.stepperWrapper}>
                  <NumberStepper
                    value={amount}
                    onChangeText={(text) => {
                      amountTouched.current = true
                      setDraftDirty(true)
                      setAmount(text)
                    }}
                    onSubmit={() => void handleSave()}
                    step={stepperStep}
                    decimals={unit === "g" || unit === "ml" ? 1 : 0}
                    accessibilityLabel={`Amount in ${displayUnit(unit)}`}
                    restoreOnEmpty
                    unit={
                      isCountableUnit(unit)
                        ? formatUnitName(unit, Number(amount) || 1)
                        : displayUnit(unit)
                    }
                    style={{ flex: 1 }}
                  />
                </View>

                {portionSummary?.isPiece ? (
                  <View style={[styles.glanceableCallout, isKeyboardVisible && { marginTop: 4 }]}>
                    <Text style={styles.glanceableCalloutMain} numberOfLines={1}>
                      {portionSummary.countText}
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Quick Multiplier Chips */}
              {!isKeyboardVisible && (
                <View style={styles.multiplierRow}>
                  {[0.5, 1, 1.5, 2, 3].map((mult) => (
                    <Pressable
                      key={mult}
                      onPress={() => {
                        const base =
                          food.serving.amount || (unit === "g" || unit === "ml" ? 100 : 1)
                        const val = Math.round(base * mult * 10) / 10
                        amountTouched.current = true
                        setDraftDirty(true)
                        setAmount(String(val))
                      }}
                      style={styles.multiplierChip}
                      accessibilityRole="button"
                      accessibilityLabel={`Scale to ${mult}× serving`}
                    >
                      <Text style={styles.multiplierText}>{mult}×</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          </Plate>

          <View style={styles.dockActionRow}>
            <Plate style={{ flexShrink: 0 }}>
              <Pressable
                onPress={() => {
                  Keyboard.dismiss()
                  safeBack()
                }}
                onPressIn={dockBackPress.onPressIn}
                onPressOut={dockBackPress.onPressOut}
                hitSlop={12}
                style={[
                  styles.dockBackBtn,
                  isKeyboardVisible && { minHeight: 46, height: 46 },
                  dockBackPress.pressed && { transform: [{ translateX: 3 }, { translateY: 3 }] },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Feather name="arrow-left" size={20} color={colors.text} />
              </Pressable>
            </Plate>
            <Plate style={{ flex: 1 }} offset={saving ? 0 : 3}>
              <Pressable
                onPress={() => void handleSave()}
                onPressIn={dockSavePress.onPressIn}
                onPressOut={dockSavePress.onPressOut}
                disabled={saving}
                hitSlop={12}
                style={[
                  styles.dockSaveBtn,
                  saving && styles.dockSaveBtnDisabled,
                  isKeyboardVisible && { minHeight: 46, height: 46 },
                  dockSavePress.pressed && { transform: [{ translateX: 3 }, { translateY: 3 }] },
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  saving
                    ? "Saving…"
                    : isEditing
                      ? `Save ${portionSummary?.countText ?? formatFoodAmount(Number(amount) || 0, unit)}`
                      : `Log ${portionSummary?.countText ?? formatFoodAmount(Number(amount) || 0, unit)} to diary`
                }
                accessibilityState={{ disabled: saving }}
              >
                <Feather name="check" size={20} color={onVoltOf(colors)} aria-hidden />
                <Text style={styles.dockSaveText} numberOfLines={1}>
                  {saving
                    ? "Saving…"
                    : isEditing
                      ? `Save ${portionSummary?.countText ?? formatFoodAmount(Number(amount) || 0, unit)}`
                      : `Log ${portionSummary?.countText ?? formatFoodAmount(Number(amount) || 0, unit)}`}
                </Text>
              </Pressable>
            </Plate>
          </View>
        </View>
      </ModalContainer>

      <DatePickerModal
        visible={datePickerOpen}
        dateKey={entryDate}
        onSelect={(key) => {
          if (key !== entryDate) {
            setEntryDate(key)
            setDraftDirty(true)
          }
        }}
        onClose={() => setDatePickerOpen(false)}
      />
    </View>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    scroll: { flex: 1 },
    content: { flexGrow: 1 },
    page: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.md },
    center: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centerContent: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: spacing.lg,
      gap: spacing.md,
    },
    loadingText: { color: colors.textMuted, fontSize: 14 },
    link: {
      color: colors.primary,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontSize: 13,
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    linkBtn: {
      marginTop: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: 10,
      backgroundColor: colors.surface,
      borderWidth: borders.width,
      borderColor: colors.border,
      borderRadius: radii.none,
    },
    headerBlock: {
      marginBottom: 2,
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: spacing.sm,
    },
    titleBlock: { flex: 1 },
    title: {
      fontSize: 22,
      lineHeight: 26,
      fontWeight: "700",
      color: colors.text,
      letterSpacing: 0.2,
      fontFamily: fonts.mono,
    },
    producer: {
      fontSize: 14,
      color: colors.textMuted,
      marginTop: 2,
      fontFamily: fonts.mono,
    },
    subtitleRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: 10,
      rowGap: 2,
      marginTop: 3,
    },
    subtitle: {
      fontSize: 13,
      color: colors.textMuted,
      fontFamily: fonts.mono,
    },
    mealSection: {
      marginBottom: 2,
    },
    sectionLabel: {
      color: colors.text,
      fontSize: 11,
      fontWeight: "700",
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginBottom: 6,
      fontFamily: fonts.mono,
    },
    mealRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    mealChip: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      paddingVertical: 7,
      borderRadius: radii.none,
      backgroundColor: colors.surface,
      borderWidth: borders.width,
      borderColor: colors.border,
    },
    mealChipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    mealChipText: {
      fontSize: 12,
      color: colors.text,
      fontWeight: "600",
      fontFamily: fonts.mono,
    },
    mealChipTextSelected: {
      color: colors.onPrimary,
      fontFamily: fonts.mono,
    },
    dateChip: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: spacing.xs + 2,
      paddingHorizontal: spacing.md,
      paddingVertical: 9,
      borderRadius: radii.none,
      backgroundColor: colors.surface,
      borderWidth: borders.width,
      borderColor: colors.border,
    },
    dateChipText: {
      fontSize: 12,
      color: colors.text,
      fontWeight: "600",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.3,
    },
    nutritionSection: {
      gap: spacing.md,
    },
    noteSection: {
      marginTop: 0,
    },
    noteInput: {
      minHeight: 64,
      // Positioned so the field paints above the Plate sheet behind it on
      // web, where an absolute sibling otherwise covers a static textarea.
      position: "relative",
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
      fontSize: 14,
      lineHeight: 20,
      color: colors.text,
      fontFamily: fonts.mono,
      textAlignVertical: "top",
    },
    bottomDock: {
      borderTopWidth: borders.width,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
      gap: spacing.sm,
    },
    bottomDockKeyboard: {
      paddingTop: 4,
      paddingBottom: 4,
      gap: 4,
    },
    dockActionRow: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: spacing.sm,
    },
    dockBackBtn: {
      width: 52,
      minHeight: 56,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    dockSaveBtn: {
      flex: 1,
      minHeight: 56,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: voltOf(colors),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    dockSaveBtnDisabled: {
      opacity: 0.5,
    },
    dockSaveText: {
      fontSize: 15,
      fontWeight: "800",
      color: onVoltOf(colors),
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    portionCard: {
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      padding: spacing.md,
      gap: spacing.sm,
    },
    portionCardKeyboard: {
      padding: spacing.sm,
      gap: 6,
    },
    portionHeaderRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 6,
      marginBottom: 4,
      flexWrap: "wrap",
    },
    portionTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.text,
      letterSpacing: 0.2,
      fontFamily: fonts.mono,
      textTransform: "uppercase",
    },
    unitBadge: {
      backgroundColor: colors.surfaceAlt,
      borderWidth: borders.width,
      borderColor: colors.border,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: radii.none,
    },
    unitBadgeText: {
      fontSize: 11,
      fontWeight: "600",
      color: colors.textMuted,
      fontFamily: fonts.mono,
    },
    servingBlock: {
      marginBottom: 2,
    },
    servingRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
      paddingBottom: 2,
    },
    chip: {
      paddingHorizontal: spacing.sm + 4,
      paddingVertical: 10,
      minHeight: 44,
      borderRadius: radii.none,
      backgroundColor: colors.surfaceAlt,
      borderWidth: borders.width,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    chipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipText: {
      fontSize: 14,
      color: colors.text,
      fontWeight: "500",
      fontFamily: fonts.mono,
    },
    chipTextSelected: {
      color: colors.onPrimary,
      fontWeight: "700",
      fontFamily: fonts.mono,
    },
    headerBadgeGroup: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flexWrap: "wrap",
      flexShrink: 1,
      justifyContent: "flex-end",
    },
    pieceCountBadge: {
      backgroundColor: `${colors.primary}18`,
      borderWidth: borders.width,
      borderColor: colors.primary,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: radii.none,
      maxWidth: 160,
    },
    pieceCountBadgeText: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.primary,
      fontFamily: fonts.mono,
      textTransform: "uppercase",
    },
    keyboardDismissBtn: {
      backgroundColor: colors.surfaceAlt,
      borderWidth: borders.width,
      borderColor: colors.border,
      paddingHorizontal: 6,
      paddingVertical: 3,
      borderRadius: radii.none,
      alignItems: "center",
      justifyContent: "center",
    },
    stepperContainer: {
      alignItems: "stretch",
      justifyContent: "center",
      marginVertical: 2,
    },
    stepperWrapper: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      flexWrap: "nowrap",
    },
    glanceableCallout: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      marginTop: 6,
      paddingVertical: 3,
      paddingHorizontal: 8,
      backgroundColor: `${colors.primary}12`,
      borderWidth: borders.widthThin,
      borderColor: `${colors.primary}33`,
    },
    glanceableCalloutMain: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.primary,
      fontFamily: fonts.mono,
    },
    glanceableCalloutSub: {
      fontSize: 13,
      fontWeight: "500",
      color: colors.textMuted,
      fontFamily: fonts.mono,
    },
    multiplierRow: {
      flexDirection: "row",
      gap: 6,
      marginTop: 2,
    },
    multiplierChip: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      minHeight: 44,
      paddingVertical: 10,
      borderRadius: radii.none,
      backgroundColor: colors.surfaceAlt,
      borderWidth: borders.width,
      borderColor: colors.border,
    },
    multiplierText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.primary,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
    },
  })
