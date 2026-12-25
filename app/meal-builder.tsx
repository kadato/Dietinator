import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native"
import { Stack, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router"
import { Feather } from "@expo/vector-icons"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useFoodSearch } from "@/hooks/useFoodSearch"
import { useKeyboardInset } from "@/hooks/useKeyboardVisible"
import { useLayout } from "@/hooks/useLayout"
import { useTheme } from "@/hooks/useTheme"
import { useSafeBack } from "@/hooks/useSafeBack"
import { useApp } from "@/context/AppContext"
import { useToast } from "@/context/ToastContext"
import { deleteMeal, duplicateMeal, getMealById, mealTotals, saveMeal } from "@/services/meals"
import { consumePendingMealFood } from "@/services/meal-scan-pending"
import { getFavoriteFoods, getRecentFoods, getFoodsByIds } from "@/db/food-cache"
import { getFoodRemote } from "@/services/yazio/foods"
import { mergeFoodResults } from "@/utils/food-search"
import type { FoodServing, MealItem, SearchFoodResult } from "@/types"
import { nutrientsForAmount } from "@/utils/nutrients"
import {
  formatServingOption,
  resolveServingOption,
  servingOptionsFor,
  stepperStepForServing,
} from "@/utils/food-display"
import { routeParam } from "@/utils/route"
import { confirmAction } from "@/utils/confirm"
import { ModalContainer } from "@/components/ModalContainer"
import { LogDock } from "@/components/LogDock"
import { ServingPickerModal } from "@/components/ServingPickerModal"
import { FoodListItem } from "@/components/FoodListItem"
import { MacroPills } from "@/components/MacroPills"
import { NutritionFactsCard } from "@/components/NutritionFactsCard"
import { NumberStepper } from "@/components/NumberStepper"

import { fonts, borders, radii } from "@/theme"
import { Plate } from "@/components/Plate"
import { IconWell } from "@/components/IconWell"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { Input, InputField } from "@ui/input"

function servingAmountFor(food: SearchFoodResult): number {
  return food.serving.amount > 0 ? food.serving.amount : 100
}

/**
 * Fill serving presets from the local food cache for meals saved before
 * `servings` was stored on an item. Cache reads only, so opening a meal never
 * waits on the network.
 */
async function withCachedServingOptions(items: MealItem[]): Promise<MealItem[]> {
  if (items.every((item) => item.servings?.length)) return items
  const missing = items.filter((item) => !item.servings?.length)
  try {
    const foods = await getFoodsByIds(missing.map((item) => item.product_id))
    return items.map((item) => {
      if (item.servings?.length) return item
      const servings = foods.get(item.product_id)?.servings
      return servings?.length ? { ...item, servings } : item
    })
  } catch {
    return items
  }
}

export default function MealBuilderScreen() {
  const safeBack = useSafeBack()
  const router = useRouter()
  const navigation = useNavigation()
  const params = useLocalSearchParams<{ mealId?: string }>()
  const mealId = routeParam(params.mealId)
  const isEditing = Boolean(mealId)

  const { colors } = useTheme()
  const { width } = useLayout()
  const insets = useSafeAreaInsets()
  const { settings } = useApp()
  const { showError, showSuccess, showWarning } = useToast()

  const [name, setName] = useState("")
  const [items, setItems] = useState<MealItem[]>([])
  const [initialName, setInitialName] = useState("")
  const [initialItemsKey, setInitialItemsKey] = useState("[]")
  const [query, setQuery] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const searchInputRef = useRef<TextInput>(null)
  const [loadingMeal, setLoadingMeal] = useState(isEditing)
  const [saving, setSaving] = useState(false)
  const [servingPickerProductId, setServingPickerProductId] = useState<string | null>(null)
  // Synchronous save flag, same race as manual-entry: setSaving re-renders
  // async, so save/delete/duplicate navigation must bypass the discard
  // guard via this ref.
  const savingRef = useRef(false)
  const { inset: keyboardInset, onRootLayout } = useKeyboardInset()

  const isDirty =
    !saving && (name.trim() !== initialName.trim() || JSON.stringify(items) !== initialItemsKey)

  // Disable the iOS sheet swipe only while there is something to lose. A
  // memoized object keeps the option update off every render.
  const gestureOptions = useMemo(() => ({ gestureEnabled: !isDirty }), [isDirty])

  const openSearch = useCallback(() => {
    setSearchOpen(true)
  }, [])

  const closeSearch = useCallback(() => {
    setQuery("")
    setSearchOpen(false)
    searchInputRef.current?.blur()
  }, [])

  // An edge swipe can discard unsaved meal text.
  // If edits remain unsaved, confirm before you leave.
  useEffect(() => {
    const unsub = navigation.addListener("beforeRemove", (e) => {
      if (savingRef.current || !isDirty) return
      e.preventDefault()
      confirmAction({
        title: "Discard changes?",
        message: "This meal has unsaved edits. Discard them and go back?",
        confirmLabel: "Discard",
        onConfirm: () => navigation.dispatch(e.data.action),
      })
    })
    return unsub
  }, [navigation, isDirty])

  // Hardware back closes search first. Unsaved edits are handled by the
  // beforeRemove guard above, so this listener never confirms on its own:
  // doing both prompted twice (once here, once from the dispatched back).
  // Focus-scoped: a pushed scan screen sits above this one, and an unscoped
  // listener would swallow its Back press.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "web" || !searchOpen) return
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (savingRef.current) return false
        closeSearch()
        return true
      })
      return () => sub.remove()
    }, [searchOpen, closeSearch]),
  )

  const emptyQuery = useCallback(async () => {
    const [favorites, recent] = await Promise.all([getFavoriteFoods(), getRecentFoods(20)])
    return mergeFoodResults(favorites, recent)
  }, [])

  const {
    foods: results,
    loading: localSearching,
    remoteLoading,
  } = useFoodSearch(query, {
    emptyQuery,
    localDebounceMs: 40,
    remoteDebounceMs: 180,
    cacheScope: settings.food_database_country,
  })
  const searching = localSearching || remoteLoading

  const isBlank = !query.trim()
  const cappedResults = useMemo(() => results.slice(0, isBlank ? 12 : 30), [isBlank, results])

  useEffect(() => {
    if (!mealId) return
    let cancelled = false
    ;(async () => {
      try {
        const meal = await getMealById(mealId)
        if (cancelled) return
        if (!meal) {
          showError(new Error("Meal not found."), "Meal not found. It may have been deleted.")
          safeBack()
          return
        }
        setName(meal.name)
        const loadedItems = await withCachedServingOptions(meal.items)
        if (cancelled) return
        setItems(loadedItems)
        setInitialName(meal.name)
        setInitialItemsKey(JSON.stringify(loadedItems))
      } catch (error) {
        if (!cancelled) showError(error, "Could not load meal.")
      } finally {
        if (!cancelled) setLoadingMeal(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [mealId, safeBack, showError])

  const addFood = useCallback((food: SearchFoodResult) => {
    const addAmount = servingAmountFor(food)
    setItems((prev) => {
      const existing = prev.find((item) => item.product_id === food.product_id)
      if (existing) {
        return prev.map((item) =>
          item.product_id === food.product_id
            ? { ...item, amount: Math.round((item.amount + addAmount) * 10) / 10 }
            : item,
        )
      }
      return [
        ...prev,
        {
          product_id: food.product_id,
          name: food.name,
          producer: food.producer ?? "",
          amount: addAmount,
          base_unit: food.base_unit || "g",
          nutrients: food.nutrients,
          serving: food.serving,
          ...(food.servings?.length ? { servings: food.servings } : {}),
        },
      ]
    })
    // Search rows carry no serving presets. Ask for the detail once in the
    // background so named portions show up without blocking the add.
    if (!food.servings?.length) {
      void getFoodRemote(food.product_id)
        .then((fresh) => {
          const servings = fresh?.servings
          if (!servings?.length) return
          setItems((prev) =>
            prev.map((item) =>
              item.product_id === food.product_id && !item.servings?.length
                ? { ...item, servings }
                : item,
            ),
          )
        })
        .catch(() => undefined)
    }
  }, [])

  const setItemServing = useCallback((productId: string, option: FoodServing) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.product_id !== productId) return item
        const serving = resolveServingOption(item.nutrients, item.serving, item.base_unit, option)
        return {
          ...item,
          serving,
          amount: option.amount > 0 ? option.amount : item.amount,
        }
      }),
    )
  }, [])

  // A barcode scanned from this screen lands here on return. The builder stays
  // mounted under the scan modal, so the pending food is picked up on focus
  // without losing the typed name or the items already added.
  useFocusEffect(
    useCallback(() => {
      const pending = consumePendingMealFood()
      if (pending) {
        addFood(pending)
        showSuccess(`${pending.name} added.`, "Scanned")
      }
    }, [addFood, showSuccess]),
  )

  const setItemAmount = useCallback((productId: string, value: string) => {
    const parsed = Number(value)
    setItems((prev) =>
      prev.map((item) =>
        item.product_id === productId
          ? { ...item, amount: value === "" ? 0 : Number.isFinite(parsed) ? parsed : item.amount }
          : item,
      ),
    )
  }, [])

  const removeItem = useCallback((productId: string) => {
    setItems((prev) => prev.filter((item) => item.product_id !== productId))
  }, [])

  const totals = useMemo(() => mealTotals({ items }), [items])

  const itemNutrients = useCallback(
    (item: MealItem) =>
      nutrientsForAmount(item.nutrients, item.serving, item.amount, item.base_unit),
    [],
  )

  const servingItem = useMemo(
    () => items.find((item) => item.product_id === servingPickerProductId) ?? null,
    [items, servingPickerProductId],
  )

  const servingOptions = useMemo(
    () =>
      servingItem
        ? servingOptionsFor(servingItem.servings, servingItem.base_unit, servingItem.serving)
        : [],
    [servingItem],
  )

  const servingDetail = useCallback(
    (option: FoodServing) => {
      if (!servingItem) return null
      const scaled = nutrientsForAmount(
        servingItem.nutrients,
        servingItem.serving,
        option.amount,
        servingItem.base_unit,
      )
      return `${Math.round(scaled.kcal)} kcal`
    },
    [servingItem],
  )

  const stepFor = useCallback(
    (item: MealItem) => stepperStepForServing(item.serving, item.base_unit || "g"),
    [],
  )

  const handleSave = async () => {
    if (savingRef.current || saving) return
    if (!name.trim()) {
      showWarning("Give your meal a name.", "Missing name")
      return
    }
    if (items.length === 0) {
      showWarning("Add at least one food to the meal.", "No foods yet")
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      await saveMeal({ id: mealId ?? undefined, name: name.trim(), items })
      showSuccess("Meal saved.", "Saved")
      safeBack()
    } catch (error) {
      showError(error, "Could not save meal.")
      savingRef.current = false
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = () => {
    if (!mealId || savingRef.current || saving) return
    confirmAction({
      title: "Delete meal?",
      message: `Remove "${name.trim() || "this meal"}" from your meals?`,
      confirmLabel: "Delete",
      onConfirm: async () => {
        if (savingRef.current) return
        savingRef.current = true
        setSaving(true)
        try {
          await deleteMeal(mealId)
          showSuccess("Meal deleted.", "Done")
          safeBack()
        } catch (error) {
          savingRef.current = false
          setSaving(false)
          showError(error, "Could not delete meal.")
        }
      },
    })
  }

  const handleDuplicate = async () => {
    if (!mealId || savingRef.current || saving) return
    const duplicateName = name.trim() || initialName.trim()
    if (!duplicateName) {
      showWarning("Give your meal a name.", "Missing name")
      return
    }
    if (items.length === 0) {
      showWarning("Add at least one food to the meal.", "No foods yet")
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      // Duplicate what is on screen, including unsaved edits, not the stored
      // row. Typing a new name and pressing copy produced the old name before.
      const dup = await duplicateMeal(mealId, { name: duplicateName, items })
      showSuccess(`Duplicated "${dup.name}".`, "Meal duplicated")
      safeBack()
    } catch (error) {
      savingRef.current = false
      setSaving(false)
      showError(error, "Could not duplicate meal.")
    }
  }

  if (loadingMeal) {
    return (
      <Box
        className="flex-1 items-center justify-center"
        style={{ backgroundColor: colors.surfaceAlt }}
      >
        <ActivityIndicator color={colors.primary} />
      </Box>
    )
  }

  const safeBottom = insets.bottom
  const listBottomPadding = keyboardInset > 0 ? keyboardInset + 96 : 132
  const bottomOffset = keyboardInset > 0 ? keyboardInset + 8 : safeBottom + 12

  return (
    <View className="flex-1" style={{ backgroundColor: colors.background }} onLayout={onRootLayout}>
      {/* iOS dismisses a modal sheet with a downward swipe before JS sees a
          beforeRemove event, which would drop unsaved edits silently. Disable
          that native gesture while dirty so the back key prompts instead. */}
      <Stack.Screen options={gestureOptions} />
      <ModalContainer surface maxWidth={640}>
        <Box className="flex-row items-center gap-3 px-3 pb-2 pt-3">
          <IconWell icon="shopping-bag" accent={colors.primary} size={40} plated />
          <Text
            size="xl"
            className="flex-1 font-mono uppercase tracking-widest"
            style={{
              color: colors.text,
              fontFamily: fonts.mono,
              fontWeight: "700",
              letterSpacing: 0.4,
            }}
          >
            {isEditing ? "Edit meal" : "New meal"}
          </Text>
          {isEditing ? (
            <Box className="flex-row items-center gap-2">
              <Pressable
                onPress={handleDuplicate}
                disabled={saving}
                hitSlop={12}
                className="h-10 w-10 items-center justify-center rounded-none border active:bg-background-200"
                style={{
                  backgroundColor: colors.surfaceAlt,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                }}
                accessibilityRole="button"
                accessibilityLabel="Duplicate meal"
                accessibilityState={{ disabled: saving }}
              >
                <Feather name="copy" size={18} color={colors.text} />
              </Pressable>
              <Pressable
                onPress={handleDelete}
                disabled={saving}
                hitSlop={12}
                className="h-10 w-10 items-center justify-center rounded-none border active:bg-background-200"
                style={{
                  backgroundColor: colors.surfaceAlt,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                }}
                accessibilityRole="button"
                accessibilityLabel="Delete meal"
                accessibilityState={{ disabled: saving }}
              >
                <Feather name="trash-2" size={18} color={colors.danger} />
              </Pressable>
            </Box>
          ) : (
            <Box className="w-10" />
          )}
        </Box>

        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            paddingBottom: listBottomPadding,
          }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          <Box className="px-3">
            <Text
              size="xs"
              bold
              className="mb-1.5 font-mono uppercase tracking-widest"
              style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.08 }}
            >
              Meal name
            </Text>
            <Input
              size="md"
              variant="outline"
              className="mb-4 rounded-none border"
              style={{
                backgroundColor: colors.surface,
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
              }}
            >
              <InputField
                placeholder="Cornflakes with milk"
                value={name}
                onChangeText={setName}
                autoCorrect={false}
                accessibilityLabel="Meal name"
                returnKeyType="done"
                onSubmitEditing={() => void handleSave()}
                style={{ fontFamily: fonts.mono }}
              />
            </Input>

            {items.length > 0 ? (
              <>
                <Box className="mb-1.5 flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <Text
                    size="xs"
                    bold
                    className="font-mono uppercase tracking-widest"
                    style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.08 }}
                  >
                    In your meal
                  </Text>
                  <Text
                    size="xs"
                    bold
                    className="font-tabular font-mono uppercase tracking-widest"
                    style={{
                      color: colors.textMuted,
                      fontFamily: fonts.mono,
                      letterSpacing: 0.08,
                    }}
                  >
                    {Math.round(totals.kcal)} kcal
                  </Text>
                </Box>
                {items.map((item) => {
                  const itemN = itemNutrients(item)
                  const options = servingOptionsFor(item.servings, item.base_unit, item.serving)
                  return (
                    <Plate key={item.product_id} style={{ marginBottom: 10 }}>
                      <Box
                        className="flex-row items-center gap-2.5 border px-3.5 py-3"
                        style={{
                          borderWidth: borders.width,
                          borderColor: colors.border,
                          borderRadius: radii.none,
                          backgroundColor: colors.surface,
                          elevation: 0,
                        }}
                      >
                        <Box className="min-w-0 flex-1">
                          <Text
                            size="md"
                            bold
                            className="font-mono uppercase tracking-widest"
                            style={{
                              color: colors.text,
                              fontFamily: fonts.mono,
                              letterSpacing: 0.04,
                            }}
                            numberOfLines={1}
                          >
                            {item.name}
                          </Text>
                          <Box className="mt-1 min-w-0 flex-row flex-wrap items-center gap-1.5">
                            <Text
                              size="xs"
                              className="font-mono uppercase tabular-nums tracking-widest"
                              style={{
                                color: colors.textMuted,
                                fontFamily: fonts.mono,
                                letterSpacing: 0.04,
                              }}
                            >
                              {Math.round(itemN.kcal)} kcal
                            </Text>
                            <MacroPills
                              protein={itemN.protein}
                              carbs={itemN.carbs}
                              fat={itemN.fat}
                              size="xs"
                            />
                          </Box>
                          {options.length > 1 ? (
                            <Pressable
                              onPress={() => setServingPickerProductId(item.product_id)}
                              hitSlop={6}
                              className="mt-1.5 flex-row items-center gap-1 self-start border px-2 py-1"
                              style={{
                                borderWidth: borders.width,
                                borderColor: colors.border,
                                borderRadius: radii.none,
                                backgroundColor: colors.surfaceAlt,
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={`Change serving for ${item.name}`}
                              accessibilityValue={{
                                text: formatServingOption(item.serving, item.base_unit),
                              }}
                            >
                              <Text
                                size="xs"
                                numberOfLines={1}
                                style={{
                                  maxWidth: 150,
                                  fontFamily: fonts.mono,
                                  color: colors.text,
                                }}
                              >
                                {formatServingOption(item.serving, item.base_unit)}
                              </Text>
                              <Feather name="chevron-down" size={12} color={colors.textMuted} />
                            </Pressable>
                          ) : null}
                        </Box>
                        <NumberStepper
                          value={item.amount === 0 ? "" : String(item.amount)}
                          onChangeText={(value) => setItemAmount(item.product_id, value)}
                          onSubmit={() => void handleSave()}
                          step={stepFor(item)}
                          decimals={1}
                          size="sm"
                          restoreOnEmpty
                          accessibilityLabel={`Amount for ${item.name} in ${item.base_unit}`}
                        />
                        <Text
                          size="xs"
                          className="w-6 font-mono uppercase"
                          style={{ color: colors.textMuted, fontFamily: fonts.mono }}
                        >
                          {item.base_unit}
                        </Text>
                        <Pressable
                          onPress={() => removeItem(item.product_id)}
                          hitSlop={6}
                          className="h-8 w-8 items-center justify-center rounded-none border"
                          style={{
                            backgroundColor: `${colors.danger}14`,
                            borderWidth: borders.width,
                            borderColor: colors.border,
                            borderRadius: radii.none,
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${item.name}`}
                        >
                          <Feather name="trash-2" size={15} color={colors.danger} />
                        </Pressable>
                      </Box>
                    </Plate>
                  )
                })}
                <Box className="mb-4 mt-2">
                  <NutritionFactsCard
                    nutrients={totals}
                    servingLabel=""
                    baseAmount={items.reduce((s, i) => s + (i.amount || 0), 0) || 100}
                  />
                </Box>
              </>
            ) : (
              <Text
                size="sm"
                className="mb-5 mt-2 px-6 text-center font-mono leading-5"
                style={{ color: colors.textMuted, fontFamily: fonts.mono }}
              >
                No foods in this meal yet. Use the search below to add them.
              </Text>
            )}

            <Text
              size="xs"
              bold
              className="mb-1.5 mt-4 font-mono uppercase tracking-widest"
              style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.08 }}
            >
              Add foods
            </Text>
            {searching ? <ActivityIndicator className="py-2" color={colors.primary} /> : null}
          </Box>

          {cappedResults.map((food) => (
            <FoodListItem
              key={food.product_id}
              food={food}
              accentColor={colors.primary}
              onPress={addFood}
              onQuickAdd={addFood}
              quickAddVariant="pill"
            />
          ))}

          <Box className="px-3">
            {!searching && !isBlank && results.length > 30 ? (
              <Text
                size="xs"
                className="py-2 text-center font-mono"
                style={{ color: colors.textMuted, fontFamily: fonts.mono }}
              >
                First 30. Refine your search.
              </Text>
            ) : null}
            {!searching && !isBlank && results.length === 0 ? (
              <Text
                size="sm"
                className="py-3 text-center font-mono"
                style={{ color: colors.textMuted, fontFamily: fonts.mono }}
              >
                No foods found. Try a different search.
              </Text>
            ) : null}

            {isEditing ? (
              <Plate style={{ marginTop: 32 }}>
                <Pressable
                  className="items-center rounded-none py-3 active:bg-background-100"
                  onPress={handleDelete}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel="Delete meal"
                  style={{
                    borderWidth: borders.width,
                    borderColor: colors.danger,
                    backgroundColor: colors.surface,
                    borderRadius: radii.none,
                  }}
                >
                  <Text
                    size="md"
                    className="font-mono uppercase tracking-widest"
                    style={{
                      color: colors.danger,
                      fontFamily: fonts.mono,
                      fontWeight: "700",
                      letterSpacing: 0.06,
                    }}
                  >
                    Delete meal
                  </Text>
                </Pressable>
              </Plate>
            ) : null}
          </Box>
        </ScrollView>

        <LogDock
          colors={colors}
          bottomOffset={bottomOffset}
          accent={colors.primary}
          compact
          searchOpen={searchOpen}
          query={query}
          onQueryChange={setQuery}
          searchInputRef={searchInputRef}
          searchPlaceholder="Search foods…"
          searchFabLabel={width < 420 ? "Search…" : "Search foods…"}
          onBack={safeBack}
          onOpenSearch={openSearch}
          onCloseSearch={closeSearch}
          onScan={() => router.push({ pathname: "/scan", params: { from: "meal-builder" } })}
          scanIconColor={colors.onPrimary}
          onSave={() => void handleSave()}
          saving={saving}
        />
      </ModalContainer>

      <ServingPickerModal
        visible={servingItem !== null}
        title={servingItem?.name ?? "Serving"}
        options={servingOptions}
        baseUnit={servingItem?.base_unit ?? "g"}
        selected={servingItem?.serving ?? null}
        detailFor={servingDetail}
        onSelect={(option) => {
          if (servingItem) setItemServing(servingItem.product_id, option)
          setServingPickerProductId(null)
        }}
        onClose={() => setServingPickerProductId(null)}
      />
    </View>
  )
}
