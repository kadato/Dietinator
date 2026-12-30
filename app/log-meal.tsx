import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import {
  BackHandler,
  Platform,
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  FlatList,
  ScrollView,
  ActivityIndicator,
} from "react-native"
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router"
import { Swipeable } from "react-native-gesture-handler"
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { FoodListItem } from "@/components/FoodListItem"
import { SortableFavoriteList } from "@/components/SortableFavoriteList"
import { EmptyState } from "@/components/EmptyState"
import { OfflineBanner } from "@/components/OfflineBanner"
import { CreateOptionsModal } from "@/components/CreateOptionsModal"
import { useFoodSearch } from "@/hooks/useFoodSearch"
import { useKeyboardInset } from "@/hooks/useKeyboardVisible"
import { useApp, useYazioAvailability } from "@/context/AppContext"
import { useToast } from "@/context/ToastContext"
import { getFoodIcon } from "@/utils/food-icon"
import { getSuggestedFoods } from "@/services/yazio/foods"
import { getFavoriteFoods, getRecentFoodUsages, updateFavoriteOrder } from "@/db/food-cache"
import { deleteFoodEntry, getDiaryEntriesForDate, quickLogFood } from "@/services/diary"
import { duplicateMeal, listMeals, logMealToDiary, mealTotals } from "@/services/meals"
import type {
  DiaryEntry,
  FoodNutrients,
  Meal,
  MealType,
  RecentFoodUsage,
  SearchFoodResult,
} from "@/types"
import {
  filterFoodsByQuery,
  filterRecentUsagesByQuery,
  matchesAllTokens,
  mergeFoodResults,
  queryTokens,
  suggestFoodQuery,
} from "@/utils/food-search"
import { normalizedSearchAmount, sumNutrients } from "@/utils/nutrients"
import { MEAL_LABELS, MEAL_ICONS } from "@/utils/meals"
import { displayUnit, formatEntryAmount } from "@/utils/food-display"
import { formatNumber, formatThousands } from "@/utils/format"
import { confirmAction } from "@/utils/confirm"
import { formatDisplayDate, toDateKey } from "@/utils/date"
import { routeParam } from "@/utils/route"
import { useTheme } from "@/hooks/useTheme"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { useLayout } from "@/hooks/useLayout"
import { useSafeBack } from "@/hooks/useSafeBack"
import { ModalContainer } from "@/components/ModalContainer"
import { LogDock } from "@/components/LogDock"
import { MealListItem } from "@/components/MealListItem"
import { MacroPills } from "@/components/MacroPills"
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

type FoodCategory = "foods" | "meals"
type ListMode = "frequent" | "recent" | "favorites"
type ActiveTab = "frequent" | "recent" | "favorites" | "meals"

interface TabOption {
  id: ActiveTab
  label: string
  icon: keyof typeof Feather.glyphMap
}

const TABS: TabOption[] = [
  { id: "frequent", label: "Frequent", icon: "zap" },
  { id: "recent", label: "Recent", icon: "clock" },
  { id: "favorites", label: "Favorites", icon: "star" },
  { id: "meals", label: "Meals", icon: "shopping-bag" },
]

const ZERO_TOTALS: FoodNutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 }

// Search text and the last settled results survive leaving and reopening the
// modal for the same meal and date. Empty queries are never stored, and
// clearing or closing search drops the entry.
type RememberedSearch = { query: string; results: SearchFoodResult[] }
const rememberedSearches = new Map<string, RememberedSearch>()
const MAX_REMEMBERED_SEARCHES = 24

function searchMemoryKey(mealType: MealType, date: string): string {
  return `${mealType}\u0000${date}`
}

function storeRememberedSearch(key: string, value: RememberedSearch): void {
  rememberedSearches.delete(key)
  rememberedSearches.set(key, value)
  while (rememberedSearches.size > MAX_REMEMBERED_SEARCHES) {
    const oldest = rememberedSearches.keys().next()
    if (oldest.done) break
    rememberedSearches.delete(oldest.value)
  }
}

type FoodRow = SearchFoodResult | RecentFoodUsage

function isUsageRow(row: FoodRow): row is RecentFoodUsage {
  return "lastLoggedAt" in row
}

/** Distinct foods from usage rows, keeping the most-recently-used order. */
function usageFoods(usages: RecentFoodUsage[]): SearchFoodResult[] {
  const seen = new Set<string>()
  const foods: SearchFoodResult[] = []
  for (const usage of usages) {
    if (!seen.has(usage.food.product_id)) {
      seen.add(usage.food.product_id)
      foods.push(usage.food)
    }
  }
  return foods
}

export default function LogMealScreen() {
  const router = useRouter()
  const safeBack = useSafeBack()
  const params = useLocalSearchParams<{ meal?: string; date?: string }>()
  const mealType = (routeParam(params.meal) ?? "lunch") as MealType
  const date = routeParam(params.date) ?? toDateKey()
  const { settings } = useApp()
  const { yazioAvailable } = useYazioAvailability()
  const { showError, showWarning, showSuccess, showUndoFab } = useToast()
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)
  const insets = useSafeAreaInsets()
  const { width } = useLayout()
  // Labels stay visible at every width, like the app tab bar. Below 640px
  // the key stacks icon over label so the four destinations fit a phone
  // without squeezing the words off.
  const narrow = width < 360

  const accent = colors[mealType]

  const searchSlot = searchMemoryKey(mealType, date)
  const rememberedQuery = rememberedSearches.get(searchSlot)?.query ?? ""
  const [category, setCategory] = useState<FoodCategory>("foods")
  const [query, setQuery] = useState(rememberedQuery)
  const [searchOpen, setSearchOpen] = useState(() => rememberedQuery.trim().length > 0)
  const searchInputRef = useRef<TextInput>(null)
  const trimmedQuery = query.trim()
  const hasQuery = trimmedQuery.length > 0
  const [listMode, setListMode] = useState<ListMode>("frequent")
  const [meals, setMeals] = useState<Meal[]>([])
  const [loggingMealId, setLoggingMealId] = useState<string | null>(null)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [pressedTab, setPressedTab] = useState<string | null>(null)
  const [pressedDock, setPressedDock] = useState<"back" | "search" | "scan" | null>(null)
  const [morePressed, setMorePressed] = useState(false)
  const [reorderFavorites, setReorderFavorites] = useState(false)

  const activeTab: ActiveTab = category === "meals" ? "meals" : listMode

  const openSearch = useCallback(() => {
    setSearchOpen(true)
  }, [])

  const closeSearch = useCallback(() => {
    setQuery("")
    setSearchOpen(false)
    searchInputRef.current?.blur()
  }, [])

  // System back closes search and the options sheet first. Without that handler the
  // gesture closes the whole log-meal modal while the user searches.
  // Focus-scoped: after pushing add-food or scan this screen stays mounted, and
  // an unscoped listener would swallow the first Back press above it.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "web") return
      if (!searchOpen && !optionsOpen) return
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (searchOpen) {
          closeSearch()
          return true
        }
        if (optionsOpen) {
          setOptionsOpen(false)
          return true
        }
        return false
      })
      return () => sub.remove()
    }, [searchOpen, optionsOpen, closeSearch]),
  )

  // Web keyboard shortcuts: "/" or Cmd/Ctrl+K jumps straight into search.
  // Escape clears a typed query first, then closes the search field.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web") return
      const handler = (event: KeyboardEvent) => {
        if (optionsOpen) return
        const target = event.target as HTMLElement | null
        const inField = Boolean(target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
          event.preventDefault()
          setSearchOpen(true)
          setTimeout(() => searchInputRef.current?.focus(), 0)
          return
        }
        if (event.key === "/" && !inField && !event.metaKey && !event.ctrlKey && !event.altKey) {
          event.preventDefault()
          setSearchOpen(true)
          setTimeout(() => searchInputRef.current?.focus(), 0)
          return
        }
        if (event.key === "Escape" && searchOpen) {
          event.preventDefault()
          if (query.length > 0) {
            setQuery("")
            searchInputRef.current?.focus()
          } else {
            closeSearch()
          }
        }
      }
      window.addEventListener("keydown", handler)
      return () => window.removeEventListener("keydown", handler)
    }, [closeSearch, optionsOpen, query.length, searchOpen]),
  )

  const handleTabPress = useCallback((tabId: ActiveTab) => {
    setReorderFavorites(false)
    if (tabId === "meals") {
      setCategory("meals")
    } else {
      setCategory("foods")
      setListMode(tabId)
    }
  }, [])
  // YAZIO's suggestions for this meal slot arrive async and patch into the
  // "Frequent" list, so the local favorites/recents render instantly instead of
  // waiting on the network.
  const [suggestions, setSuggestions] = useState<SearchFoodResult[]>([])
  const [dayEntries, setDayEntries] = useState<DiaryEntry[]>([])
  const [loggedEntries, setLoggedEntries] = useState<DiaryEntry[]>([])
  // Logged card is compact by default, one strip, and expandable. While
  // searching it also collapses so results start at the top. The query it
  // was opened under is stored so changing the query collapses it again.
  const [loggedExpanded, setLoggedExpanded] = useState(false)
  const [loggedOpenQuery, setLoggedOpenQuery] = useState<string | null>(null)
  // Quick-add in-flight row keys, product id or product id plus amount.
  const [addingKeys, setAddingKeys] = useState<Set<string>>(new Set())
  const addingKeysRef = useRef<Set<string>>(new Set())
  // Open swipeable logged rows, so a cancelled swipe-delete can snap back.
  const swipeableRefs = useRef(new Map<string, Swipeable | null>())
  const { inset: keyboardInset, onRootLayout } = useKeyboardInset()
  const [budgetBadgeFlash, setBudgetBadgeFlash] = useState(false)
  const prevDayKcalRef = useRef(0)
  const dayTotalsPrimedRef = useRef(false)

  const loadLoggedEntries = useCallback(async () => {
    try {
      const entries = await getDiaryEntriesForDate(date, { remote: false })
      if (!dayTotalsPrimedRef.current) {
        dayTotalsPrimedRef.current = true
        prevDayKcalRef.current = sumNutrients(entries).kcal
      }
      setDayEntries(entries)
      setLoggedEntries(entries.filter((entry) => entry.meal_type === mealType))
    } catch {
      if (!dayTotalsPrimedRef.current) {
        dayTotalsPrimedRef.current = true
        prevDayKcalRef.current = 0
      }
      setDayEntries([])
      setLoggedEntries([])
    }
  }, [date, mealType])

  const dayTotals = useMemo(() => sumNutrients(dayEntries), [dayEntries])

  const loggedExpandedInSearch = hasQuery && loggedOpenQuery === trimmedQuery
  const isLoggedExpanded = hasQuery ? loggedExpandedInSearch : loggedExpanded

  // Receipt flash on the day budget badge: when the day total moves (a
  // quick-add or meal log landed), the badge inverts to solid ink for a
  // beat. Emphasis by invert, not motion, so Reduce Motion is unaffected.
  useEffect(() => {
    if (!dayTotalsPrimedRef.current) return
    if (prevDayKcalRef.current !== dayTotals.kcal) {
      prevDayKcalRef.current = dayTotals.kcal
      setBudgetBadgeFlash(true)
      const timer = setTimeout(() => setBudgetBadgeFlash(false), 900)
      return () => clearTimeout(timer)
    }
  }, [dayTotals.kcal])
  const mealTotalsValues = useMemo(() => sumNutrients(loggedEntries), [loggedEntries])

  const mealKcal = Math.round(mealTotalsValues.kcal)

  const dayRemainingKcal = Math.max(settings.calorie_goal - dayTotals.kcal, 0)
  const dayOverKcal =
    settings.calorie_goal > 0 && dayTotals.kcal > settings.calorie_goal
      ? dayTotals.kcal - settings.calorie_goal
      : 0

  const dayProteinRemaining = Math.max((settings.protein_goal || 0) - dayTotals.protein, 0)
  const dayCarbsRemaining = Math.max((settings.carbs_goal || 0) - dayTotals.carbs, 0)
  const dayFatRemaining = Math.max((settings.fat_goal || 0) - dayTotals.fat, 0)
  const dayGoalKcal = Math.round(settings.calorie_goal)
  const dayConsumedKcal = Math.round(dayTotals.kcal)
  const dayProgressPct = dayGoalKcal > 0 ? Math.min((dayTotals.kcal / dayGoalKcal) * 100, 100) : 0

  const [favoriteFoods, setFavoriteFoods] = useState<SearchFoodResult[]>([])
  const favoriteFoodsRef = useRef<SearchFoodResult[]>([])
  const [recentUsages, setRecentUsages] = useState<RecentFoodUsage[]>([])

  const loadFavorites = useCallback(async () => {
    try {
      const items = await getFavoriteFoods()
      favoriteFoodsRef.current = items
      setFavoriteFoods(items)
    } catch {
      favoriteFoodsRef.current = []
      setFavoriteFoods([])
    }
  }, [])

  const loadRecents = useCallback(async () => {
    try {
      const usages = await getRecentFoodUsages(30)
      setRecentUsages(usages)
    } catch {
      setRecentUsages([])
    }
  }, [])

  const loadMeals = useCallback(async () => {
    try {
      setMeals(await listMeals())
    } catch (error) {
      showError(error, "Could not load meals.")
    }
  }, [showError])

  useEffect(() => {
    if (category !== "foods" || listMode !== "frequent") return
    let cancelled = false
    getSuggestedFoods(date, mealType, 5)
      .then((items) => {
        if (!cancelled) setSuggestions(items)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [category, date, listMode, mealType])

  const handleSearchError = useCallback(
    (error: unknown) => showError(error, "Could not load foods."),
    [showError],
  )

  const {
    foods: searchFoods,
    loading: localLoading,
    remoteLoading,
    refresh,
  } = useFoodSearch<SearchFoodResult>(query, {
    enabled: category === "foods" && activeTab === "frequent" && hasQuery,
    onError: handleSearchError,
    localDebounceMs: 40,
    remoteDebounceMs: 180,
    cacheScope: settings.food_database_country,
  })
  const loading = localLoading || remoteLoading

  useEffect(() => {
    if (!trimmedQuery) {
      rememberedSearches.delete(searchSlot)
      return
    }
    const entry = rememberedSearches.get(searchSlot)
    if (!entry || entry.query !== trimmedQuery) {
      storeRememberedSearch(searchSlot, { query: trimmedQuery, results: [] })
    }
  }, [searchSlot, trimmedQuery])

  useEffect(() => {
    if (category !== "foods" || activeTab !== "frequent" || !trimmedQuery || loading) return
    storeRememberedSearch(searchSlot, { query: trimmedQuery, results: searchFoods })
  }, [activeTab, category, loading, searchFoods, searchSlot, trimmedQuery])

  const loadAllData = useCallback(async () => {
    await Promise.all([loadLoggedEntries(), loadFavorites(), loadRecents(), loadMeals()])
  }, [loadFavorites, loadLoggedEntries, loadMeals, loadRecents])

  // Track the latest tab and query in refs so focus-return refreshes the active
  // search without re-running SQLite and forced remote queries on every keystroke
  // or tab switch.
  const activeTabRef = useRef(activeTab)
  const hasQueryRef = useRef(hasQuery)
  const hasFocusedOnceRef = useRef(false)
  useEffect(() => {
    activeTabRef.current = activeTab
    hasQueryRef.current = hasQuery
  }, [activeTab, hasQuery])

  // Refetch favorites/recent/meals/logged entries when returning from add-food or meal-builder.
  useFocusEffect(
    useCallback(() => {
      void loadAllData()
      if (hasFocusedOnceRef.current && activeTabRef.current === "frequent" && hasQueryRef.current) {
        refresh()
      }
      hasFocusedOnceRef.current = true
    }, [loadAllData, refresh]),
  )

  const frequentList = useMemo(() => {
    return mergeFoodResults(mergeFoodResults(suggestions, favoriteFoods), usageFoods(recentUsages))
  }, [suggestions, favoriteFoods, recentUsages])

  // Instant in-memory preview for Frequent while the 40ms SQLite and remote search starts.
  const filteredFrequentPreview = useMemo(
    () => (activeTab === "frequent" && hasQuery ? filterFoodsByQuery(frequentList, query) : []),
    [activeTab, frequentList, hasQuery, query],
  )

  // Tab lists filter on the raw query so they react keystroke-instantly.
  const filteredFavorites = useMemo(
    () => filterFoodsByQuery(favoriteFoods, query),
    [query, favoriteFoods],
  )

  const filteredRecents = useMemo(
    () => filterRecentUsagesByQuery(recentUsages, query),
    [query, recentUsages],
  )

  const filteredMeals = useMemo(() => {
    const tokens = queryTokens(query)
    if (tokens.length === 0) return meals
    return meals.filter((meal) => matchesAllTokens(meal.name, tokens))
  }, [query, meals])

  const activeFoodItems: FoodRow[] = useMemo(() => {
    if (activeTab === "favorites") {
      return filteredFavorites
    }
    if (activeTab === "recent") {
      return filteredRecents
    }
    if (!hasQuery) return frequentList
    if (searchFoods.length > 0) return searchFoods
    if (!loading) return searchFoods
    if (filteredFrequentPreview.length > 0) return filteredFrequentPreview
    const remembered = rememberedSearches.get(searchSlot)
    return remembered?.query === trimmedQuery ? remembered.results : searchFoods
  }, [
    activeTab,
    filteredFavorites,
    filteredFrequentPreview,
    filteredRecents,
    frequentList,
    hasQuery,
    loading,
    searchFoods,
    searchSlot,
    trimmedQuery,
  ])

  const openFood = useCallback(
    (food: SearchFoodResult) => {
      router.push({
        pathname: "/add-food",
        params: { meal: mealType, date, productId: food.product_id },
      })
    },
    [date, mealType, router],
  )

  const handleQuickAdd = useCallback(
    async (food: SearchFoodResult, amount?: number) => {
      const targetAmount = amount ?? food.last_amount
      const key = targetAmount != null ? `${food.product_id}:${targetAmount}` : food.product_id
      if (addingKeysRef.current.has(key)) return
      addingKeysRef.current.add(key)
      setAddingKeys((prev) => new Set(prev).add(key))
      try {
        const { entry } = await quickLogFood({
          date,
          mealType,
          food,
          amount: targetAmount,
        })
        // Update logged totals optimistically in the same frame, then sync recents in the background.
        setDayEntries((prev) => [...prev, entry])
        setLoggedEntries((prev) => [...prev, entry])
        void loadRecents()
        // Show only the small Undo FAB, no huge toast banner that covers the dock.
        showUndoFab(`${food.name} added`, () => {
          setDayEntries((prev) => prev.filter((e) => e.id !== entry.id))
          setLoggedEntries((prev) => prev.filter((e) => e.id !== entry.id))
          deleteFoodEntry(entry.id)
            .then(() => Promise.all([loadLoggedEntries(), loadRecents()]))
            .catch(() => void loadLoggedEntries())
        })
      } catch (error) {
        showError(error, "Could not add food.")
      } finally {
        addingKeysRef.current.delete(key)
        setAddingKeys((prev) => {
          const next = new Set(prev)
          next.delete(key)
          return next
        })
      }
    },
    [date, loadLoggedEntries, loadRecents, mealType, showError, showUndoFab],
  )

  const openEdit = useCallback(
    (entry: DiaryEntry) => {
      router.push({
        pathname: "/add-food",
        params: { entryId: entry.id, meal: mealType, date },
      })
    },
    [date, mealType, router],
  )

  const onDeleteEntry = useCallback(
    (entry: DiaryEntry) => {
      confirmAction({
        title: "Delete entry?",
        message: `Remove "${entry.food_name}" from ${formatDisplayDate(date)}?`,
        confirmLabel: "Delete",
        onConfirm: async () => {
          try {
            await deleteFoodEntry(entry.id)
            await loadLoggedEntries()
          } catch (error) {
            showError(error, "Could not delete entry.")
          }
        },
        onCancel: () => swipeableRefs.current.get(entry.id)?.close(),
      })
    },
    [date, loadLoggedEntries, showError],
  )

  const handleLogMeal = useCallback(
    async (meal: Meal) => {
      if (loggingMealId) return
      setLoggingMealId(meal.id)
      try {
        const { logged, skipped } = await logMealToDiary({ date, mealType, meal })
        if (logged === 0) {
          showWarning("No items in this meal could be logged.", "Nothing logged")
        } else {
          showSuccess(
            logged === 1
              ? `Logged 1 item from "${meal.name}".`
              : `Logged ${logged} items from "${meal.name}".`,
            "Meal logged",
          )
          // Staying on screen means the receipt must repaint here too:
          // refresh the logged section and the daily budget bar. No list
          // refresh: logging a meal must not flash the foods FlatList.
          await loadLoggedEntries()
        }
        if (skipped.length > 0) {
          showWarning(
            `Could not log: ${skipped.join(", ")}. Check your connection and try again.`,
            "Some items skipped",
          )
        }
        // Stay on screen after a successful log. The logged section updates
        // in place and dismissal stays manual, X or system back. The old
        // dismissAll dumped users on the dashboard mid-browse.
      } catch (error) {
        showError(error, "Could not log this meal.")
      } finally {
        setLoggingMealId(null)
      }
    },
    [date, loadLoggedEntries, loggingMealId, mealType, showError, showSuccess, showWarning],
  )

  const handleDuplicateMeal = useCallback(
    async (meal: Meal) => {
      try {
        const dup = await duplicateMeal(meal.id)
        await loadMeals()
        showSuccess(`Duplicated "${dup.name}".`, "Meal duplicated")
      } catch (error) {
        showError(error, "Could not duplicate meal.")
      }
    },
    [loadMeals, showError, showSuccess],
  )

  const handleReorderFavorites = useCallback(
    async (reordered: SearchFoodResult[]) => {
      const previous = favoriteFoodsRef.current
      const orderedIds = reordered.map((f) => f.product_id)
      favoriteFoodsRef.current = reordered
      setFavoriteFoods(reordered)
      try {
        await updateFavoriteOrder(orderedIds)
        await loadFavorites()
      } catch (error) {
        if (favoriteFoodsRef.current === reordered) {
          favoriteFoodsRef.current = previous
          setFavoriteFoods(previous)
        }
        showError(error, "Could not reorder favorites.")
      }
    },
    [loadFavorites, showError],
  )

  const moveFavorite = useCallback(
    async (index: number, direction: -1 | 1) => {
      const previous = favoriteFoodsRef.current
      const targetIndex = index + direction
      if (targetIndex < 0 || targetIndex >= previous.length) return
      const next = [...previous]
      const [item] = next.splice(index, 1)
      next.splice(targetIndex, 0, item)
      favoriteFoodsRef.current = next
      setFavoriteFoods(next)
      try {
        await updateFavoriteOrder(next.map((f) => f.product_id))
      } catch (error) {
        if (favoriteFoodsRef.current === next) {
          favoriteFoodsRef.current = previous
          setFavoriteFoods(previous)
        }
        showError(error, "Could not reorder favorites.")
      }
    },
    [showError],
  )

  const renderFood = useCallback(
    ({ item }: { item: FoodRow }) => {
      let food: SearchFoodResult
      let quickAmount: number | undefined
      if (isUsageRow(item)) {
        food = item.food
        quickAmount = item.amount
      } else {
        food = item
        // Search results on Frequent normalize to standard 100g/ml baseline for comparison.
        // Favorites and Recents retain personal/custom logged amounts.
        quickAmount =
          hasQuery && activeTab === "frequent" ? normalizedSearchAmount(item.base_unit) : undefined
      }
      const quickAddingKey =
        quickAmount != null ? `${food.product_id}:${quickAmount}` : food.product_id
      return (
        <FoodListItem
          food={food}
          amount={quickAmount}
          accentColor={accent}
          quickAddVariant="pill"
          onPress={openFood}
          onQuickAdd={handleQuickAdd}
          quickAdding={addingKeys.has(quickAddingKey)}
        />
      )
    },
    [accent, activeTab, addingKeys, handleQuickAdd, hasQuery, openFood],
  )

  const mealTotalsById = useMemo(() => {
    const map = new Map<string, FoodNutrients>()
    for (const meal of meals) map.set(meal.id, mealTotals(meal))
    return map
  }, [meals])

  const renderMeal = useCallback(
    ({ item }: { item: Meal }) => {
      const totals = mealTotalsById.get(item.id) ?? ZERO_TOTALS
      return (
        <MealListItem
          meal={item}
          totals={totals}
          // Row press previews/edits in the builder. Committing 871 kcal
          // from an unlabeled tap was a trap; the explicit accent key below
          // is the only log control.
          onPress={() =>
            router.push({
              pathname: "/meal-builder",
              params: { mealId: item.id },
            })
          }
          onLog={() => handleLogMeal(item)}
          onEdit={() =>
            router.push({
              pathname: "/meal-builder",
              params: { mealId: item.id },
            })
          }
          onDuplicate={() => handleDuplicateMeal(item)}
          logging={loggingMealId === item.id}
          accentColor={accent}
        />
      )
    },
    [accent, handleDuplicateMeal, handleLogMeal, loggingMealId, mealTotalsById, router],
  )

  const searchPlaceholder = useMemo(() => {
    switch (activeTab) {
      case "meals":
        return "Search meals"
      case "favorites":
        return "Search favorites"
      case "recent":
        return "Search recent"
      case "frequent":
      default:
        return "Search foods"
    }
  }, [activeTab])

  const renderSearchAllAction = useCallback(
    (q: string, variant: "empty" | "footer") => {
      const footer = variant === "footer"
      return (
        <Pressable
          style={
            footer
              ? [styles.searchAllFooter, { borderColor: `${accent}40` }]
              : [styles.emptyActionBtn, { borderColor: accent }]
          }
          onPress={() => handleTabPress("frequent")}
          accessibilityRole="button"
          accessibilityLabel={`Search all foods for "${q}"`}
        >
          <Feather name="search" size={14} color={accent} aria-hidden />
          <Text
            style={
              footer
                ? [styles.searchAllFooterText, { color: accent }]
                : [styles.emptyActionText, { color: accent }]
            }
          >
            {`Search all foods for "${q}"`}
          </Text>
          {footer ? <Feather name="arrow-right" size={14} color={accent} aria-hidden /> : null}
        </Pressable>
      )
    },
    [accent, handleTabPress, styles],
  )

  const emptyInfo = useMemo((): { title: string; action?: ReactNode } => {
    const q = trimmedQuery
    if (category === "meals") {
      if (q) {
        return {
          title: `No meals match "${q}".`,
          action: renderSearchAllAction(q, "empty"),
        }
      }
      return {
        title: "No meals yet. Create one to see it here.",
        action: (
          <Pressable
            style={[styles.emptyActionBtn, { borderColor: accent }]}
            onPress={() => router.push({ pathname: "/meal-builder" })}
            accessibilityRole="button"
            accessibilityLabel="Create a new meal"
          >
            <Feather name="plus" size={14} color={accent} />
            <Text style={[styles.emptyActionText, { color: accent }]}>New meal</Text>
          </Pressable>
        ),
      }
    }

    if (listMode === "favorites") {
      if (q) {
        return {
          title: `No favorites match "${q}".`,
          action: renderSearchAllAction(q, "empty"),
        }
      }
      return { title: "No favorites yet. Star foods to see them here." }
    }

    if (listMode === "recent") {
      if (q) {
        return {
          title: `No recent foods match "${q}".`,
          action: renderSearchAllAction(q, "empty"),
        }
      }
      return { title: "No recent foods yet. Log something to see it here." }
    }

    // Frequent:
    if (q) {
      const localNames = [
        ...favoriteFoods.map((f) => f.name),
        ...recentUsages.map((u) => u.food.name),
        ...suggestions.map((f) => f.name),
      ]
      const suggestion = suggestFoodQuery(q, localNames)
      return {
        title: `No foods found matching "${q}".`,
        action: (
          <View style={{ gap: 8, width: "100%", alignItems: "center" }}>
            {suggestion ? (
              <Pressable
                style={[styles.emptyActionBtn, { borderColor: colors.primary, minHeight: 44 }]}
                onPress={() => setQuery(suggestion)}
                accessibilityRole="button"
                accessibilityLabel={`Did you mean ${suggestion}?`}
              >
                <Feather name="search" size={15} color={colors.primary} />
                <Text style={[styles.emptyActionText, { color: colors.primary }]}>
                  Did you mean &ldquo;{suggestion}&rdquo;?
                </Text>
              </Pressable>
            ) : null}
            <View
              style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}
            >
              <Pressable
                style={[styles.emptyActionBtn, { borderColor: accent, minHeight: 44 }]}
                onPress={() =>
                  router.push({
                    pathname: "/manual-entry",
                    params: { meal: mealType, date, name: q },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`Add ${q} manually`}
              >
                <Feather name="edit-3" size={15} color={accent} />
                <Text style={[styles.emptyActionText, { color: accent }]}>Add manually</Text>
              </Pressable>
              <Pressable
                style={[styles.emptyActionBtn, { borderColor: accent, minHeight: 44 }]}
                onPress={() => router.push({ pathname: "/scan", params: { meal: mealType, date } })}
                accessibilityRole="button"
                accessibilityLabel="Scan barcode"
              >
                <MaterialCommunityIcons name="barcode-scan" size={15} color={accent} />
                <Text style={[styles.emptyActionText, { color: accent }]}>Scan barcode</Text>
              </Pressable>
              <Pressable
                style={[styles.emptyActionBtn, { borderColor: colors.border, minHeight: 44 }]}
                onPress={() => setQuery("")}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Feather name="x" size={15} color={colors.textMuted} />
                <Text style={[styles.emptyActionText, { color: colors.textMuted }]}>Clear</Text>
              </Pressable>
            </View>
          </View>
        ),
      }
    }
    return { title: "Search or scan to log food." }
  }, [
    accent,
    category,
    colors.border,
    colors.primary,
    colors.textMuted,
    date,
    favoriteFoods,
    listMode,
    mealType,
    recentUsages,
    renderSearchAllAction,
    router,
    setQuery,
    styles,
    suggestions,
    trimmedQuery,
  ])

  const filterStatusBar = useMemo(() => {
    const q = trimmedQuery
    if (!q) return null
    const count = category === "meals" ? filteredMeals.length : activeFoodItems.length
    const isSearchingAll = activeTab === "frequent" && loading
    const searchingLabel = remoteLoading ? "Searching YAZIO" : "Searching saved foods"
    return (
      <View style={styles.filterStatusRow}>
        <View style={styles.filterStatusLeft}>
          {isSearchingAll ? (
            <ActivityIndicator
              size="small"
              color={accent}
              style={{ transform: [{ scale: 0.7 }] }}
            />
          ) : (
            <Feather name="filter" size={12} color={accent} />
          )}
          <Text style={[styles.filterStatusText, { color: colors.textMuted }]} numberOfLines={2}>
            {activeTab === "frequent"
              ? isSearchingAll
                ? count > 0
                  ? `${count} ${count === 1 ? "result" : "results"} · ${searchingLabel}…`
                  : `${searchingLabel}…`
                : `${count} ${count === 1 ? "result" : "results"} for "${q}"`
              : `${count} ${count === 1 ? "match" : "matches"} in ${activeTab}`}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            setQuery("")
            searchInputRef.current?.focus()
          }}
          hitSlop={8}
          style={{ minHeight: 44, justifyContent: "center" }}
          accessibilityRole="button"
          accessibilityLabel="Clear search filter"
        >
          <Text style={[styles.filterStatusClear, { color: accent }]}>CLEAR</Text>
        </Pressable>
      </View>
    )
  }, [
    accent,
    activeFoodItems.length,
    activeTab,
    category,
    colors.textMuted,
    filteredMeals.length,
    loading,
    remoteLoading,
    styles,
    trimmedQuery,
  ])

  const listFooter = useMemo(() => {
    const q = trimmedQuery
    if (!q) return null
    if (activeTab === "frequent") return null
    return renderSearchAllAction(q, "footer")
  }, [activeTab, renderSearchAllAction, trimmedQuery])

  const loggedSection =
    loggedEntries.length > 0 ? (
      <View style={styles.loggedWrapCompact}>
        <Pressable
          style={styles.loggedCollapsedBarCompact}
          hitSlop={8}
          onPress={() => {
            if (hasQuery) {
              setLoggedOpenQuery(isLoggedExpanded ? null : trimmedQuery)
            } else {
              setLoggedExpanded((v) => !v)
            }
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: isLoggedExpanded }}
          accessibilityLabel={`Logged in ${MEAL_LABELS[mealType]}, ${loggedEntries.length} ${
            loggedEntries.length === 1 ? "item" : "items"
          }, ${mealKcal} kcal. Tap to ${isLoggedExpanded ? "collapse" : "expand"}.`}
        >
          <Feather
            name={isLoggedExpanded ? "chevron-up" : "chevron-down"}
            size={14}
            color={colors.textMuted}
            aria-hidden
          />
          <View style={styles.loggedCollapsedItemsCompact}>
            <Text style={styles.loggedCollapsedTextCompact}>
              {narrow ? "" : "Logged in "}
              {MEAL_LABELS[mealType]}
            </Text>
            <Text style={styles.loggedCollapsedTextCompact}>
              {loggedEntries.length} {loggedEntries.length === 1 ? "item" : "items"}
            </Text>
            <Text style={[styles.loggedCollapsedTextCompact, { color: colors.textMuted }]}>
              {mealKcal} kcal
            </Text>
          </View>
        </Pressable>
        {!isLoggedExpanded ? (
          <View style={styles.loggedCollapsedPreview}>
            {loggedEntries.slice(0, 3).map((e) => (
              <View key={e.id} style={styles.loggedCollapsedPreviewRow}>
                <Text style={styles.loggedCollapsedPreviewItem} numberOfLines={1}>
                  {e.food_name}
                </Text>
                <View style={styles.loggedCollapsedPreviewMeta}>
                  <Text style={styles.loggedCollapsedPreviewText} numberOfLines={1}>
                    {formatNumber(e.amount)}
                    {displayUnit(e.unit)}
                  </Text>
                  <Text style={styles.loggedCollapsedPreviewText} numberOfLines={1}>
                    {Math.round(e.kcal)} kcal
                  </Text>
                </View>
              </View>
            ))}
            {loggedEntries.length > 3 ? (
              <View style={styles.loggedCollapsedPreviewMoreRow}>
                <Text style={styles.loggedCollapsedPreviewMore}>
                  +{loggedEntries.length - 3} more
                </Text>
                <Text style={styles.loggedCollapsedPreviewMore}>Tap to expand</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <View style={styles.loggedHeaderCompact}>
              <MacroPills
                protein={mealTotalsValues.protein}
                carbs={mealTotalsValues.carbs}
                fat={mealTotalsValues.fat}
                size="xs"
              />
            </View>
            <ScrollView
              style={styles.loggedList}
              contentContainerStyle={{ gap: 0 }}
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
            >
              {loggedEntries.map((entry) => (
                <Swipeable
                  key={entry.id}
                  ref={(ref) => {
                    if (ref) swipeableRefs.current.set(entry.id, ref)
                    else swipeableRefs.current.delete(entry.id)
                  }}
                  overshootRight={false}
                  renderRightActions={() => (
                    <Pressable
                      style={styles.swipeDelete}
                      onPress={() => onDeleteEntry(entry)}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${entry.food_name}`}
                    >
                      <Feather name="trash-2" size={18} color={colors.onPrimary} />
                    </Pressable>
                  )}
                >
                  <View style={styles.loggedRow}>
                    <Pressable
                      style={styles.loggedMain}
                      onPress={() => openEdit(entry)}
                      accessibilityRole="button"
                      // Mirrors the visible name + portion + kcal + macro pills (2.5.3).
                      accessibilityLabel={`Edit ${entry.food_name}, ${formatEntryAmount(entry)}, ${Math.round(entry.kcal)} kcal, ${formatNumber(entry.protein)}g ${formatNumber(entry.carbs)}g ${formatNumber(entry.fat)}g`}
                    >
                      <View style={[styles.loggedIconWrap, { backgroundColor: `${accent}18` }]}>
                        <MaterialCommunityIcons
                          name={getFoodIcon(entry.food_name, entry)}
                          size={20}
                          color={accent}
                        />
                      </View>
                      <View style={styles.loggedInfo}>
                        <Text style={styles.loggedName}>{entry.food_name}</Text>
                        <View style={styles.loggedSubRow}>
                          <Text style={styles.loggedSub}>{formatEntryAmount(entry)}</Text>
                          <Text style={styles.loggedSub}>{Math.round(entry.kcal)} kcal</Text>
                          <MacroPills
                            protein={entry.protein}
                            carbs={entry.carbs}
                            fat={entry.fat}
                            size="xs"
                          />
                        </View>
                      </View>
                    </Pressable>
                    <Pressable
                      style={[styles.loggedIconBtn, { backgroundColor: `${accent}1a` }]}
                      onPress={() => openEdit(entry)}
                      hitSlop={8}
                      accessibilityRole="button"
                      // "details" disambiguates from the row's own edit action.
                      accessibilityLabel={`Edit ${entry.food_name} details`}
                    >
                      <Feather name="edit-2" size={16} color={accent} />
                    </Pressable>
                    <Pressable
                      style={[styles.loggedIconBtn, { backgroundColor: `${colors.danger}1a` }]}
                      onPress={() => onDeleteEntry(entry)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${entry.food_name}`}
                    >
                      <Feather name="trash-2" size={16} color={colors.danger} />
                    </Pressable>
                  </View>
                </Swipeable>
              ))}
            </ScrollView>
          </View>
        )}
      </View>
    ) : null

  const favoritesToolbar =
    category === "foods" &&
    listMode === "favorites" &&
    !query.trim() &&
    favoriteFoods.length > 1 ? (
      <View style={styles.reorderBar}>
        <Text style={styles.reorderTitle}>{favoriteFoods.length} Favorites</Text>
        <Pressable
          style={[
            styles.reorderBtn,
            reorderFavorites && { backgroundColor: accent, borderColor: accent },
          ]}
          onPress={() => setReorderFavorites((v) => !v)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={reorderFavorites ? "Done reordering" : "Reorder favorites"}
        >
          <Feather
            name={reorderFavorites ? "check-circle" : "repeat"}
            size={15}
            color={reorderFavorites ? colors.onPrimary : colors.text}
          />
          <Text style={[styles.reorderBtnText, reorderFavorites && { color: colors.onPrimary }]}>
            {reorderFavorites ? "Done" : "Reorder"}
          </Text>
        </Pressable>
      </View>
    ) : null

  const safeBottom = insets.bottom
  const bottomOffset = keyboardInset > 0 ? keyboardInset + 8 : safeBottom + 12
  // Clear the floating bottom cluster (56px key + plate) at any safe-area
  // inset, not just on zero-inset screens.
  const listBottomPadding = bottomOffset + 72

  return (
    <View style={styles.container} onLayout={onRootLayout}>
      <ModalContainer surface>
        {/* Solid meal-color header plate: icon chip, title, kcal, more menu */}
        <Plate
          style={{ marginHorizontal: spacing.md, marginTop: spacing.md, marginBottom: spacing.md }}
        >
          <View
            style={[
              styles.header,
              {
                backgroundColor: accent,
                borderWidth: borders.width,
                borderColor: colors.border,
                minHeight: 56,
                paddingVertical: 10,
                marginHorizontal: 0,
              },
            ]}
          >
            <View style={styles.headerLeft}>
              <View style={[styles.mealIconBox, { backgroundColor: colors.surface }]}>
                <Feather name={MEAL_ICONS[mealType]} size={20} color={accent} />
              </View>
              <Text style={styles.title}>{MEAL_LABELS[mealType]}</Text>
              <Text style={styles.headerKcal}>
                {mealKcal} <Text style={styles.headerUnit}>kcal</Text>
              </Text>
            </View>

            <Pressable
              onPress={() => setOptionsOpen(true)}
              onPressIn={() => setMorePressed(true)}
              onPressOut={() => setMorePressed(false)}
              hitSlop={8}
              style={[
                styles.moreBtn,
                morePressed && { transform: [{ translateX: 3 }, { translateY: 3 }] },
              ]}
              accessibilityRole="button"
              accessibilityLabel="More options"
            >
              <Feather name="more-horizontal" size={20} color={colors.text} />
            </Pressable>
          </View>
        </Plate>

        {/* Daily budget hero: big consumed-vs-goal number, progress, macros left */}
        {!searchOpen ? (
          <Plate style={{ marginHorizontal: spacing.md, marginBottom: spacing.md }}>
            <View style={styles.budgetBar}>
              <View style={[styles.budgetTopRow, narrow && styles.budgetTopRowNarrow]}>
                <View style={[styles.budgetNumbers, narrow && styles.budgetNumbersNarrow]}>
                  <Text style={styles.budgetEyebrow}>Daily budget</Text>
                  <Text
                    style={styles.budgetKcal}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                  >
                    {formatThousands(dayConsumedKcal)}
                    <Text style={styles.budgetKcalGoal}>
                      {dayGoalKcal > 0 ? ` / ${formatThousands(dayGoalKcal)} kcal` : " kcal"}
                    </Text>
                  </Text>
                </View>

                {dayGoalKcal > 0 ? (
                  <View
                    style={[
                      styles.dayBudgetBadge,
                      narrow && styles.dayBudgetBadgeNarrow,
                      {
                        backgroundColor: budgetBadgeFlash
                          ? voltOf(colors)
                          : dayOverKcal > 0
                            ? colors.danger
                            : colors.primary,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayBudgetBadgeText,
                        {
                          color: budgetBadgeFlash ? onVoltOf(colors) : colors.onPrimary,
                        },
                      ]}
                    >
                      {dayOverKcal > 0
                        ? `+${formatThousands(Math.round(dayOverKcal))} over`
                        : `${formatThousands(Math.round(dayRemainingKcal))} left`}
                    </Text>
                  </View>
                ) : null}
              </View>

              {dayGoalKcal > 0 ? (
                <View style={styles.budgetBarTrack}>
                  <View
                    style={[
                      styles.budgetBarFill,
                      {
                        width: `${dayProgressPct}%`,
                        backgroundColor: dayOverKcal > 0 ? colors.danger : colors.primary,
                      },
                    ]}
                  />
                </View>
              ) : null}

              <View style={styles.budgetPillsRow}>
                <Text style={styles.budgetMacrosLabel}>Macros left</Text>
                <MacroPills
                  protein={dayProteinRemaining}
                  carbs={dayCarbsRemaining}
                  fat={dayFatRemaining}
                  size="sm"
                />
              </View>
            </View>
          </Plate>
        ) : null}

        {/* Always visible quick-switch tabs: Frequent, Recent, Favorites, Meals */}
        <View style={styles.tabBar} accessibilityRole="tablist">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id
            return (
              <Plate key={tab.id} style={{ flex: 1 }}>
                <Pressable
                  onPress={() => handleTabPress(tab.id)}
                  onPressIn={() => setPressedTab(tab.id)}
                  onPressOut={() => setPressedTab(null)}
                  hitSlop={12}
                  style={[
                    styles.tabItem,
                    width < 640 && { flexDirection: "column", gap: 2, paddingVertical: 6 },
                    isActive
                      ? {
                          backgroundColor: accent,
                          borderColor: colors.border,
                        }
                      : styles.tabItemInactive,
                    pressedTab === tab.id && {
                      transform: [{ translateX: 3 }, { translateY: 3 }],
                    },
                  ]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={tab.label}
                >
                  <Feather
                    name={tab.icon}
                    size={14.5}
                    color={isActive ? colors.onPrimary : colors.textMuted}
                    aria-hidden
                  />
                  <Text
                    style={[
                      styles.tabLabel,
                      { color: isActive ? colors.onPrimary : colors.textMuted },
                      // FAVORITES at 11px barely fits a 320px key; drop the
                      // tracking there instead of truncating the word.
                      width < 360 && { letterSpacing: 0 },
                      isActive && styles.tabLabelActive,
                    ]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              </Plate>
            )
          })}
        </View>

        <OfflineBanner visible={!yazioAvailable && hasQuery} />

        {loading && activeFoodItems.length === 0 ? (
          <View style={styles.loaderWrap}>
            <ActivityIndicator color={accent} />
            <Text style={[styles.loaderText, { color: colors.textMuted }]}>
              {remoteLoading ? "Searching YAZIO…" : "Searching saved foods…"}
            </Text>
          </View>
        ) : null}

        {category === "foods" ? (
          listMode === "favorites" && !hasQuery && reorderFavorites ? (
            <FlatList
              style={styles.list}
              data={[]}
              renderItem={() => null}
              contentContainerStyle={{ paddingBottom: listBottomPadding }}
              ListHeaderComponent={
                <>
                  {loggedSection ? (
                    <Plate style={{ marginHorizontal: spacing.md, marginBottom: spacing.md }}>
                      <View style={styles.loggedSectionWrap}>{loggedSection}</View>
                    </Plate>
                  ) : null}
                  {favoritesToolbar}
                  <SortableFavoriteList
                    foods={favoriteFoods}
                    onReorder={handleReorderFavorites}
                    onOpenFood={openFood}
                    onMoveOne={moveFavorite}
                    accentColor={accent}
                  />
                </>
              }
            />
          ) : (
            <FlatList
              style={styles.list}
              data={activeFoodItems}
              keyExtractor={(item) =>
                isUsageRow(item) ? `${item.food.product_id}-${item.amount}` : item.product_id
              }
              initialNumToRender={12}
              maxToRenderPerBatch={10}
              windowSize={7}
              removeClippedSubviews={Platform.OS === "android"}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              contentContainerClassName={
                activeFoodItems.length === 0 && !loading ? "grow justify-center" : "pt-1"
              }
              contentContainerStyle={{
                paddingBottom: listBottomPadding,
              }}
              ListHeaderComponent={
                <>
                  {loggedSection ? (
                    <Plate style={{ marginHorizontal: spacing.md, marginBottom: spacing.md }}>
                      <View style={styles.loggedSectionWrap}>{loggedSection}</View>
                    </Plate>
                  ) : null}
                  {favoritesToolbar}
                  {filterStatusBar}
                </>
              }
              renderItem={renderFood}
              ListEmptyComponent={
                !loading ? (
                  <EmptyState
                    icon={
                      activeTab === "frequent"
                        ? hasQuery
                          ? "search"
                          : "zap"
                        : activeTab === "recent"
                          ? "clock"
                          : "star"
                    }
                    iconColor={accent}
                    title={emptyInfo.title}
                    action={emptyInfo.action}
                    variant="compact"
                  />
                ) : null
              }
              ListFooterComponent={listFooter}
            />
          )
        ) : (
          <FlatList
            style={styles.list}
            data={filteredMeals}
            keyExtractor={(item) => item.id}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerClassName={
              filteredMeals.length === 0 && !loading ? "grow justify-center" : ""
            }
            contentContainerStyle={{
              paddingBottom: listBottomPadding,
            }}
            ListHeaderComponent={
              <>
                {loggedSection ? (
                  <Plate style={{ marginHorizontal: spacing.md, marginBottom: spacing.md }}>
                    <View style={styles.loggedSectionWrap}>{loggedSection}</View>
                  </Plate>
                ) : null}
                <Plate style={{ marginHorizontal: spacing.md, marginBottom: spacing.md }}>
                  <Pressable
                    style={styles.newMealBtn}
                    onPress={() => router.push({ pathname: "/meal-builder" })}
                    accessibilityRole="button"
                    accessibilityLabel="Create a new meal"
                  >
                    <Feather name="shopping-bag" size={20} color={colors.onPrimary} />
                    <Text style={styles.newMealText}>New meal</Text>
                  </Pressable>
                </Plate>
                {filterStatusBar}
              </>
            }
            renderItem={renderMeal}
            ListEmptyComponent={
              !loading ? (
                <EmptyState
                  icon="shopping-bag"
                  iconColor={accent}
                  title={emptyInfo.title}
                  action={emptyInfo.action}
                  variant="compact"
                />
              ) : null
            }
            ListFooterComponent={listFooter}
          />
        )}

        <LogDock
          colors={colors}
          bottomOffset={bottomOffset}
          accent={accent}
          searchOpen={searchOpen}
          query={query}
          onQueryChange={setQuery}
          searchInputRef={searchInputRef}
          searchPlaceholder={narrow ? "Search" : searchPlaceholder}
          searchFabLabel={narrow ? "Search" : searchPlaceholder}
          onBack={safeBack}
          onOpenSearch={openSearch}
          onCloseSearch={closeSearch}
          onScan={() => router.push({ pathname: "/scan", params: { meal: mealType, date } })}
          scanIconColor={onVoltOf(colors)}
          pressedDock={pressedDock}
          onPressedDockChange={setPressedDock}
        />
      </ModalContainer>

      <CreateOptionsModal
        visible={optionsOpen}
        mealType={mealType}
        date={date}
        onClose={() => setOptionsOpen(false)}
      />
    </View>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.md,
    },
    headerLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
      minWidth: 0,
    },
    mealIconBox: {
      width: 36,
      height: 36,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    title: {
      fontSize: 20,
      fontWeight: "800",
      color: colors.onPrimary,
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    headerKcal: {
      fontSize: 17,
      fontWeight: "800",
      color: colors.onPrimary,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      marginLeft: 2,
    },
    headerUnit: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.onPrimary,
      fontFamily: fonts.mono,
      textTransform: "uppercase",
    },
    moreBtn: {
      width: 44,
      height: 44,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    tabBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      marginHorizontal: spacing.md,
      marginBottom: spacing.md,
    },
    tabItem: {
      // Do not use flex: 1 here. Inside Plate's auto-height wrapper, flex
      // overrides the fixed height on Android and collapses the key to a
      // label-less sliver.
      width: "100%",
      minWidth: 0,
      height: 52,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingVertical: 10,
      paddingHorizontal: 4,
      borderRadius: radii.none,
      borderWidth: borders.width,
    },
    tabItemInactive: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
    },
    tabLabel: {
      fontSize: 11,
      fontWeight: "700",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.2,
    },
    tabLabelActive: {
      fontWeight: "800",
    },
    swipeDelete: {
      width: 72,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.danger,
    },
    loaderWrap: {
      paddingVertical: spacing.md,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
    },
    loaderText: {
      fontSize: 12,
      fontWeight: "700",
      fontFamily: fonts.mono,
    },
    list: { flex: 1 },
    newMealBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
      paddingVertical: spacing.md,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: colors.primary,
    },
    newMealText: { color: colors.onPrimary, fontWeight: "700", fontSize: 16 },
    loggedSectionWrap: {
      maxHeight: 260,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      overflow: "hidden",
    },
    loggedList: {
      maxHeight: 160,
      gap: 0,
    },
    loggedWrapCompact: {
      padding: spacing.sm,
      borderRadius: radii.none,
      backgroundColor: colors.surface,
    },
    loggedCollapsedBarCompact: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      paddingVertical: spacing.xs,
      minHeight: 44,
    },
    loggedCollapsedItemsCompact: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      columnGap: 10,
      rowGap: 2,
    },
    loggedCollapsedTextCompact: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.text,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    loggedHeaderCompact: {
      marginTop: spacing.xs,
      gap: spacing.xs,
    },
    loggedCollapsedPreview: {
      marginTop: spacing.xs,
      flexDirection: "column",
      gap: 3,
    },
    loggedCollapsedPreviewRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingVertical: 2,
      borderBottomWidth: 1,
      borderBottomColor: `${colors.border}12`,
    },
    loggedCollapsedPreviewMeta: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "flex-end",
      columnGap: 8,
      rowGap: 2,
      flexShrink: 0,
    },
    loggedCollapsedPreviewText: {
      flexShrink: 0,
      fontSize: 11,
      fontWeight: "600",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
      lineHeight: 13,
    },
    loggedCollapsedPreviewItem: {
      flex: 1,
      minWidth: 0,
      fontSize: 11,
      fontWeight: "700",
      color: colors.text,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    loggedCollapsedPreviewMoreRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: 8,
      rowGap: 2,
      marginTop: 4,
    },
    loggedCollapsedPreviewMore: {
      fontSize: 11,
      fontWeight: "600",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    loggedRow: {
      flexDirection: "row",
      alignItems: "center",
      // Opaque so the row covers the swipe-to-delete action when closed.
      backgroundColor: colors.surface,
      // 12 between the icon keys so their 6px hit slops never overlap.
      gap: 12,
      paddingVertical: spacing.sm + 2,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    loggedMain: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm + 2,
    },
    loggedIconWrap: {
      width: 44,
      height: 44,
      borderRadius: radii.none,
      alignItems: "center",
      justifyContent: "center",
    },
    loggedInfo: { flex: 1, minWidth: 0 },
    loggedName: {
      fontFamily: fonts.mono,
      fontSize: 15.5,
      color: colors.text,
      fontWeight: "600",
      lineHeight: 20,
      flexWrap: "wrap",
      flexShrink: 1,
    },
    loggedSubRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      columnGap: 8,
      rowGap: 4,
      marginTop: 2.5,
    },
    loggedSub: { fontSize: 13, color: colors.textMuted },
    budgetBar: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      borderBottomWidth: 4,
      borderBottomColor: colors.primary,
      gap: spacing.sm,
    },
    budgetTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    budgetTopRowNarrow: {
      flexWrap: "wrap",
      alignItems: "flex-start",
    },
    budgetNumbers: {
      flex: 1,
      minWidth: 0,
    },
    budgetNumbersNarrow: {
      flexBasis: "100%",
    },
    budgetEyebrow: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.8,
    },
    budgetKcal: {
      fontSize: 28,
      fontWeight: "800",
      color: colors.text,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      letterSpacing: 0.2,
      marginTop: 2,
    },
    budgetKcalGoal: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
    },
    dayBudgetBadge: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.none,
      borderWidth: borders.width,
      flexShrink: 0,
      maxWidth: "44%",
    },
    dayBudgetBadgeNarrow: {
      marginLeft: "auto",
    },
    dayBudgetBadgeText: {
      fontSize: 12,
      fontWeight: "800",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    budgetBarTrack: {
      height: 14,
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      overflow: "hidden",
      flexDirection: "row",
    },
    budgetBarFill: {
      height: "100%",
      borderRadius: radii.none,
      borderTopWidth: 1.5,
      borderTopColor: "rgba(255,255,255,0.22)",
    },
    budgetPillsRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: spacing.sm,
    },
    budgetMacrosLabel: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.6,
    },
    loggedIconBtn: {
      width: 44,
      height: 44,
      borderRadius: radii.none,
      alignItems: "center",
      justifyContent: "center",
    },
    emptyActionBtn: {
      ...plateShadow(colors),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: radii.none,
      borderWidth: borders.width,
      backgroundColor: colors.surfaceAlt,
    },
    emptyActionText: {
      fontSize: 11.5,
      fontWeight: "700",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    searchAllFooter: {
      ...plateShadow(colors),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      marginHorizontal: spacing.md,
      marginTop: spacing.xs,
      marginBottom: spacing.md,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: radii.none,
      borderWidth: borders.width,
      backgroundColor: colors.surfaceAlt,
    },
    searchAllFooterText: {
      fontSize: 11.5,
      fontWeight: "700",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    filterStatusRow: {
      ...plateShadow(colors),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.md,
      paddingVertical: 4,
      marginHorizontal: spacing.md,
      marginBottom: 6,
      backgroundColor: colors.surfaceAlt,
      borderWidth: borders.width,
      borderColor: colors.border,
      borderRadius: radii.none,
    },
    filterStatusLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flex: 1,
      minWidth: 0,
    },
    filterStatusText: {
      fontSize: 12,
      fontWeight: "700",
      fontFamily: fonts.mono,
      flex: 1,
    },
    filterStatusClear: {
      fontSize: 11,
      fontWeight: "800",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      paddingLeft: 6,
    },
    reorderBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.md + 4,
      paddingVertical: spacing.xs,
      marginBottom: spacing.xs,
    },
    reorderTitle: {
      fontFamily: fonts.mono,
      fontSize: 14,
      fontWeight: "700",
      color: colors.textMuted,
    },
    reorderBtn: {
      ...plateShadow(colors),
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radii.none,
      backgroundColor: colors.surfaceAlt,
      borderWidth: borders.width,
      borderColor: colors.border,
    },
    reorderBtnText: {
      fontFamily: fonts.mono,
      fontSize: 13,
      fontWeight: "700",
      color: colors.text,
    },
  })
