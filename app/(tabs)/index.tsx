import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react"
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import { useFocusEffect, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons"
import { CalorieRing } from "@/components/CalorieRing"
import { MacroBar } from "@/components/MacroBar"
import { MealSection } from "@/components/MealSection"
import { OfflineBanner } from "@/components/OfflineBanner"
import { SyncQueueBanner } from "@/components/SyncQueueBanner"
import { DemoBanner } from "@/components/DemoBanner"
import { PageContainer } from "@/components/PageContainer"
import { DatePickerModal } from "@/components/DatePickerModal"
import { CopyFromDateModal } from "@/components/CopyFromDateModal"
import { LogWeightModal } from "@/components/LogWeightModal"
import { LogWaterModal } from "@/components/LogWaterModal"
import { MealSlotModal } from "@/components/MealSlotModal"
import { Fab } from "@/components/Fab"
import { FabCluster } from "@/components/FabCluster"
import { useApp, useYazioAvailability } from "@/context/AppContext"
import { seedDemoSession } from "@/services/demo"
import { logoutYazio } from "@/services/yazio/client"
import {
  importDiaryFromYazio,
  subscribeToSyncQueue,
  syncPendingEntries,
  type MealGoals,
  type YazioDailySummary,
} from "@/services/yazio/sync"
import { pullAgentChanges } from "@/services/agent-bridge"
import { useToast } from "@/context/ToastContext"
import type { DiaryEntry, MealType, WeightEntry } from "@/types"
import {
  copyDiaryEntries,
  copyEntriesToDate,
  deleteFoodEntry,
  getDiaryEntriesForDate,
  restoreFoodEntry,
} from "@/services/diary"
import { countUnsyncedEntries } from "@/db/diary"
import { getLatestWeightEntry, getRecentWeightEntries } from "@/db/weight"
import { addWaterEntry, deleteWaterEntry, getWaterTotalForDate } from "@/db/water"
import { getCalorieHistory } from "@/db/stats"
import { computeLogStreak } from "@/utils/adherence"
import { confirmAction } from "@/utils/confirm"
import {
  shiftDateKey,
  toDateKey,
  formatDisplayDate,
  formatHeaderDate,
  formatCompactDate,
} from "@/utils/date"
import { sumNutrients } from "@/utils/nutrients"
import { formatWaterAmount, formatWeight, waterFromMl } from "@/utils/units"
import { formatNumber, formatThousands } from "@/utils/format"
import { MEAL_TYPES } from "@/utils/meals"
import { useLayout } from "@/hooks/useLayout"
import { useTheme } from "@/hooks/useTheme"
import { spacing, layout, fonts, borders, radii } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { Card } from "@ui/card"

export default function TodayScreen() {
  const router = useRouter()
  const { settings, authenticated, isDemo, refreshSettings, refreshAuth } = useApp()
  const { yazioAvailable, setYazioAvailable } = useYazioAvailability()
  const { showError, showWarning, showUndo, showSuccess } = useToast()
  const { colors } = useTheme()
  const { isWide, isLarge, width } = useLayout()
  const insets = useSafeAreaInsets()
  // Phone metrics below the medium breakpoint, and sidebar metrics on wide
  // displays. On wide screens, the date chrome and hydration row sit inside
  // a ~380px sidebar, so they require compact sizing to avoid overflowing.
  const compact = width < layout.breakpointMedium || isWide
  // Very narrow phones (320-375px) lose the date to truncation when the
  // streak, refresh, and copy keys all show. Shrink the chrome so the
  // compact date label always fits on one line.
  const narrow = width < 380
  const [dateKey, setDateKey] = useState(toDateKey())
  const [entries, setEntries] = useState<DiaryEntry[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [mealGoals, setMealGoals] = useState<MealGoals>({})
  const [summary, setSummary] = useState<YazioDailySummary | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [copyPickerOpen, setCopyPickerOpen] = useState(false)
  const [streak, setStreak] = useState(0)
  const [localWeight, setLocalWeight] = useState<WeightEntry | null>(null)
  const [weightHistory, setWeightHistory] = useState<WeightEntry[]>([])
  const [logWeightOpen, setLogWeightOpen] = useState(false)
  const [logWaterOpen, setLogWaterOpen] = useState(false)
  const [logSlotOpen, setLogSlotOpen] = useState(false)
  const [dayWaterMl, setDayWaterMl] = useState(0)
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [demoResetting, setDemoResetting] = useState(false)
  const [pendingSync, setPendingSync] = useState(0)
  const [syncingQueue, setSyncingQueue] = useState(false)
  const [keyboardVisible, setKeyboardVisible] = useState(false)
  const [isPending, startTransition] = useTransition()
  // Session cache for the streak computation, see load() below.
  const streakCacheRef = useRef<{ day: string; count: number } | null>(null)
  // Every load gets a token. The local read is fast, but the agent pull and
  // the YAZIO import can take seconds. A load for a previous date must never
  // paint its entries under the date the user has since selected.
  const loadTokenRef = useRef(0)
  // One delayed retry after a failed background import, see load() below.
  // The timer fires after load() returns, so it goes through this ref
  // instead of closing over load itself.
  const importRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loadRef = useRef<
    | ((options?: { quiet?: boolean; force?: boolean; autoRetried?: boolean }) => Promise<void>)
    | null
  >(null)
  // If the app is left open overnight, keep following "today" as long as the
  // user was looking at today. A deliberately picked past day stays put.
  const lastKnownTodayRef = useRef(toDateKey())

  // Wrap date navigation in a transition so chevron/arrow-key changes stay
  // responsive while SQLite and network catch up in the background.
  const setDateKeyTransition = useCallback((updater: string | ((prev: string) => string)) => {
    startTransition(() => {
      setDateKey(updater as never)
    })
  }, [])

  const totals = useMemo(() => sumNutrients(entries), [entries])

  const mealEntries = useMemo(() => {
    const grouped: Record<MealType, DiaryEntry[]> = {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: [],
    }
    for (const entry of entries) {
      grouped[entry.meal_type]?.push(entry)
    }
    return grouped
  }, [entries])

  const refreshPendingSync = useCallback(async () => {
    try {
      setPendingSync(await countUnsyncedEntries())
    } catch {
      // The count is advisory. Keep the last value when SQLite hiccups.
    }
  }, [])

  const load = useCallback(
    async (options?: { quiet?: boolean; force?: boolean; autoRetried?: boolean }) => {
      const token = ++loadTokenRef.current
      const isCurrent = () => loadTokenRef.current === token
      if (importRetryTimerRef.current) {
        clearTimeout(importRetryTimerRef.current)
        importRetryTimerRef.current = null
      }
      // 1. Local first. The diary renders from SQLite before any network is
      //  touched. Stale nutrient values are refined in the background below.
      let list: DiaryEntry[]
      try {
        const [diaryEntries, weight, water, recentWeights, pending] = await Promise.all([
          getDiaryEntriesForDate(dateKey, { remote: false }),
          getLatestWeightEntry(),
          getWaterTotalForDate(dateKey),
          getRecentWeightEntries(7),
          countUnsyncedEntries(),
        ])
        if (!isCurrent()) return
        list = diaryEntries
        setEntries(list)
        setLocalWeight(weight)
        setDayWaterMl(water)
        setWeightHistory(recentWeights.slice().reverse())
        setPendingSync(pending)
        // The streak depends only on which days up to today hold entries.
        // Cache per day plus today's entry count so tab focus never re-scans
        // a year of calorie history just to repaint one number.
        const today = toDateKey()
        const cached = streakCacheRef.current
        const todayCount = dateKey === today ? list.length : undefined
        if (
          !cached ||
          cached.day !== today ||
          (todayCount !== undefined && todayCount !== cached.count)
        ) {
          const calHistory = await getCalorieHistory(shiftDateKey(today, -365))
          if (!isCurrent()) return
          setStreak(computeLogStreak(calHistory, today))
          streakCacheRef.current = { day: today, count: todayCount ?? -1 }
        }
      } catch (error) {
        if (isCurrent()) showError(error, "Could not load diary for this day.")
        return
      } finally {
        if (isCurrent()) setIsInitialLoading(false)
      }

      // 2. Background. Apply any changes external AI agents made through
      //  the /mcp endpoint, web only, then refine stale nutrients and
      //  import. Never blocks the render. Local rows painted first above,
      //  and a quiet local re-read surfaces agent edits once applied.
      await pullAgentChanges().catch(() => undefined)
      if (!isCurrent()) return
      try {
        const afterAgents = await getDiaryEntriesForDate(dateKey, { remote: false })
        if (isCurrent()) setEntries(afterAgents)
      } catch {
        // Local re-read is best-effort; the next focus reloads anyway.
      }
      if (!authenticated) {
        if (isCurrent()) setImporting(false)
        return
      }
      if (!isCurrent()) return
      setImporting(true)
      try {
        const refreshed = await getDiaryEntriesForDate(dateKey)
        if (!isCurrent()) return
        setEntries(refreshed)
        const result = await importDiaryFromYazio(dateKey, { force: options?.force })
        if (!isCurrent()) return
        setMealGoals(result.mealGoals)
        setSummary(result.summary)
        // The import may have replaced the YAZIO water row for this date.
        const updatedWater = await getWaterTotalForDate(dateKey)
        if (!isCurrent()) return
        setDayWaterMl(updatedWater)
        setYazioAvailable(!result.error)
        // Imports wrote to SQLite. A final local read with no network is the
        // source of truth and also covers entries added while importing.
        if (result.imported > 0 || result.failed > 0 || result.error) {
          const updated = await getDiaryEntriesForDate(dateKey, { remote: false })
          if (isCurrent()) setEntries(updated)
        }
        if (result.error && !options?.autoRetried && isCurrent()) {
          // Retry once, quietly, in a few seconds instead of leaving the
          // offline banner up until the user pulls to refresh. A cold start
          // on the phone often loses the first YAZIO round-trip while the
          // network stack wakes. The token check drops the retry when a
          // newer load (date change, refocus) has already replaced this one.
          importRetryTimerRef.current = setTimeout(() => {
            importRetryTimerRef.current = null
            if (loadTokenRef.current === token) {
              void loadRef.current?.({ quiet: true, force: true, autoRetried: true })
            }
          }, 5000)
        }
        if (result.error && !options?.quiet) {
          showWarning(result.error, "YAZIO import")
        } else if (!options?.quiet && result.failed > 0) {
          showWarning(
            `${result.imported} imported, ${result.failed} could not be loaded. Try again.`,
            "Partial import",
          )
        }
      } catch {
        // Import errors are reported inside importDiaryFromYazio; never block the UI here.
      } finally {
        if (isCurrent()) setImporting(false)
      }
    },
    [authenticated, dateKey, setYazioAvailable, showError, showWarning],
  )

  useEffect(() => {
    loadRef.current = load
  }, [load])

  useFocusEffect(
    useCallback(() => {
      const today = toDateKey()
      if (dateKey === lastKnownTodayRef.current && today !== lastKnownTodayRef.current) {
        // Follow midnight. The effect re-runs with the new dateKey and loads
        // the new day, so skip the stale load for yesterday.
        lastKnownTodayRef.current = today
        setDateKey(today)
        return
      }
      lastKnownTodayRef.current = today
      startTransition(() => {
        void load({ quiet: true })
      })
    }, [dateKey, load]),
  )

  // Background pushes finish after the focus load, so refresh the pending
  // count when the queue changes instead of polling it.
  useEffect(() => subscribeToSyncQueue(() => void refreshPendingSync()), [refreshPendingSync])

  useEffect(() => {
    return () => {
      if (importRetryTimerRef.current) clearTimeout(importRetryTimerRef.current)
    }
  }, [])

  // `keyboardVisible` only feeds the web arrow-key guard below. Subscribing on
  // native re-rendered the whole diary on every keyboard toggle for a state
  // nothing there reads.
  useEffect(() => {
    if (Platform.OS !== "web") return
    const showSub = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true))
    const hideSub = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false))
    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [])

  const [showShortcuts, setShowShortcuts] = useState(false)

  // Desktop affordance: left and right arrows page through diary days, the
  // same contract the chevron buttons offer. Web-only, inert while any modal
  // is up or a text field owns the keyboard, and active only while Today is
  // the focused tab. Tab screens stay mounted, so an unscoped listener would
  // also page the diary while Stats or Settings is visible.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web") return
      const handler = (event: KeyboardEvent) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
        if (keyboardVisible) return
        if (pickerOpen || copyPickerOpen || logWeightOpen || logWaterOpen || logSlotOpen) {
          return
        }
        const target = event.target as HTMLElement | null
        if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
        setDateKeyTransition((d) => shiftDateKey(d, event.key === "ArrowLeft" ? -1 : 1))
      }
      window.addEventListener("keydown", handler)
      return () => window.removeEventListener("keydown", handler)
    }, [
      keyboardVisible,
      pickerOpen,
      copyPickerOpen,
      logWeightOpen,
      logWaterOpen,
      logSlotOpen,
      setDateKeyTransition,
    ]),
  )

  const openAdd = useCallback(
    (mealType: MealType) => {
      router.push({
        pathname: "/log-meal",
        params: { meal: mealType, date: dateKey },
      })
    },
    [dateKey, router],
  )

  const openEdit = useCallback(
    (entryId: string) => {
      router.push({
        pathname: "/add-food",
        params: { entryId, date: dateKey },
      })
    },
    [dateKey, router],
  )

  const handleSyncQueue = useCallback(async () => {
    if (syncingQueue) return
    setSyncingQueue(true)
    try {
      const synced = await syncPendingEntries()
      const remaining = await countUnsyncedEntries()
      setPendingSync(remaining)
      if (synced > 0) {
        showSuccess(synced === 1 ? "Synced 1 entry." : `Synced ${synced} entries.`, "Sync")
      } else if (remaining > 0) {
        showWarning("Still waiting. Check your connection and try again.", "Sync")
      } else {
        showSuccess("Everything is synced.", "Sync")
      }
    } catch (error) {
      showError(error, "Could not sync entries.")
    } finally {
      setSyncingQueue(false)
    }
  }, [syncingQueue, showError, showSuccess, showWarning])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await load({ force: true })
    setRefreshing(false)
  }, [load])

  const handleResetDemo = useCallback(async () => {
    if (demoResetting) return
    setDemoResetting(true)
    try {
      await seedDemoSession()
      await refreshSettings()
      await refreshAuth()
      await load({ quiet: true })
      showSuccess("Sample meals, weight and water are fresh again.", "Demo reset")
    } catch (error) {
      showError(error, "Could not reset the demo.")
    } finally {
      setDemoResetting(false)
    }
  }, [demoResetting, load, refreshAuth, refreshSettings, showError, showSuccess])

  const handleExitDemo = useCallback(async () => {
    if (demoResetting) return
    try {
      await logoutYazio()
    } catch (error) {
      showError(error, "Could not sign out.")
      return
    }
    await refreshAuth()
  }, [demoResetting, refreshAuth, showError])

  const onDeleteEntry = useCallback(
    (id: string) => {
      const entry = entries.find((e) => e.id === id)
      confirmAction({
        title: "Delete entry?",
        message: `Remove "${entry?.food_name ?? "this item"}" from the diary?`,
        confirmLabel: "Delete",
        onConfirm: async () => {
          try {
            await deleteFoodEntry(id)
            await load({ quiet: true })
            if (entry) {
              showUndo(`"${entry.food_name}" removed.`, () => {
                restoreFoodEntry(entry)
                  .then(() => load({ quiet: true }))
                  .catch(() => undefined)
              })
            }
          } catch (error) {
            showError(error, "Could not delete entry.")
          }
        },
      })
    },
    [entries, load, showError, showUndo],
  )

  const handleCopyFromPreview = useCallback(
    async (sourceDate: string, selectedIds: Set<string>) => {
      if (sourceDate === dateKey) {
        showWarning("Pick a different day than the current one.", "Same day")
        return
      }
      if (selectedIds.size === 0) {
        showWarning("Select at least one item to copy.", "Nothing selected")
        return
      }
      try {
        const sourceEntries = await getDiaryEntriesForDate(sourceDate, { remote: false })
        const filtered = sourceEntries.filter((e) => selectedIds.has(e.id))
        const count = await copyDiaryEntries(filtered, dateKey)
        if (count === 0) {
          showWarning(`Nothing was logged on ${formatDisplayDate(sourceDate)}.`, "Nothing to copy")
        } else {
          await load({ quiet: true })
        }
      } catch (error) {
        showError(error, "Could not copy entries.")
      }
    },
    [dateKey, load, showError, showWarning],
  )

  const handleCopyYesterday = useCallback(async () => {
    const sourceDate = shiftDateKey(dateKey, -1)
    try {
      const count = await copyEntriesToDate(sourceDate, dateKey)
      if (count === 0) {
        showWarning(`Nothing was logged on ${formatDisplayDate(sourceDate)}.`, "Nothing to copy")
        return
      }
      await load({ quiet: true })
      showSuccess(
        `${count} ${count === 1 ? "entry" : "entries"} copied from ${formatDisplayDate(sourceDate)}.`,
        "Copied yesterday",
      )
    } catch (error) {
      showError(error, "Could not copy yesterday.")
    }
  }, [dateKey, load, showError, showSuccess, showWarning])

  // Keyboard shortcuts are focus-scoped for the same reason as the arrow
  // keys above. Without this, pressing N or 1 on Stats acted on the diary.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web") return
      const handler = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null
        if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
        if (event.metaKey || event.ctrlKey || event.altKey) return
        if (keyboardVisible) return
        if (pickerOpen || copyPickerOpen || logWeightOpen || logWaterOpen || logSlotOpen) {
          if (event.key === "Escape" && showShortcuts) setShowShortcuts(false)
          return
        }
        if (event.key === "?" || (event.key === "/" && event.shiftKey)) {
          event.preventDefault()
          setShowShortcuts((v) => !v)
          return
        }
        if (event.key === "Escape" && showShortcuts) {
          setShowShortcuts(false)
          return
        }
        if (showShortcuts) return
        if (event.key === "n" || event.key === "N") {
          event.preventDefault()
          setLogSlotOpen(true)
        } else if (event.key === "c" || event.key === "C") {
          event.preventDefault()
          setCopyPickerOpen(true)
        } else if (event.key === "r" || event.key === "R") {
          event.preventDefault()
          void onRefresh()
        } else if (event.key === "w" || event.key === "W") {
          event.preventDefault()
          setLogWaterOpen(true)
        } else if (event.key === "e" || event.key === "E") {
          event.preventDefault()
          setLogWeightOpen(true)
        } else if (event.key >= "1" && event.key <= "4") {
          const meal = MEAL_TYPES[Number(event.key) - 1]
          if (meal) {
            event.preventDefault()
            openAdd(meal)
          }
        }
      }
      window.addEventListener("keydown", handler)
      return () => window.removeEventListener("keydown", handler)
    }, [
      keyboardVisible,
      pickerOpen,
      copyPickerOpen,
      logWeightOpen,
      logWaterOpen,
      logSlotOpen,
      showShortcuts,
      onRefresh,
      openAdd,
    ]),
  )

  const renderMealSections = (grid?: boolean) =>
    MEAL_TYPES.map((meal) => {
      const section = (
        <MealSection
          key={`${dateKey}-${meal}`}
          mealType={meal}
          dateKey={dateKey}
          entries={mealEntries[meal]}
          mealGoal={mealGoals[meal]}
          onAdd={openAdd}
          onEdit={openEdit}
          onDelete={onDeleteEntry}
        />
      )
      return grid ? (
        <View key={meal} className="min-w-0">
          {section}
        </View>
      ) : (
        section
      )
    })

  const yazioWeight = summary?.weight
  // Locally logged weigh-ins take precedence over the YAZIO profile weight.
  const displayedWeight = localWeight?.weight_kg ?? yazioWeight
  // water_log holds both local pours and the replaceable YAZIO daily total, so
  // one sum is the full day. The old sum of local pours plus the raw summary
  // would count imported water twice.
  const waterIntake = dayWaterMl
  const waterGoal = settings.water_goal_ml > 0 ? settings.water_goal_ml : (summary?.waterGoal ?? 0)

  const handleQuickWater = async (amount: number) => {
    try {
      const entry = await addWaterEntry({ date: dateKey, amountMl: amount })
      await load({ quiet: true })
      showUndo(`${formatWaterAmount(amount, settings.units)} water added.`, async () => {
        try {
          await deleteWaterEntry(entry.id)
          await load({ quiet: true })
        } catch {}
      })
    } catch (error) {
      showError(error, "Could not log water.")
    }
  }

  const todayKey = toDateKey()

  const emptyDiaryCard = (arrow: "arrow-up" | "arrow-down") => (
    <Box
      className="mb-3 gap-2 overflow-hidden border px-4 py-3"
      style={{
        borderWidth: borders.width,
        borderColor: colors.primary,
        backgroundColor: `${colors.primary}10`,
        borderRadius: radii.none,
      }}
    >
      <Box className="flex-row items-center gap-2">
        <Feather name={arrow} size={14} color={colors.primary} />
        <Text
          size="xs"
          bold
          className="flex-1"
          style={{ fontFamily: fonts.mono, color: colors.text, letterSpacing: 0.04 }}
        >
          Log a meal
        </Text>
      </Box>
      <Box className="mt-1 flex-row flex-wrap gap-2">
        <Pressable
          onPress={() => setLogSlotOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Log food to start diary"
          className="flex-row items-center justify-center gap-1.5 px-4 active:opacity-80"
          style={{
            backgroundColor: colors.primary,
            borderWidth: borders.width,
            borderColor: colors.primary,
            borderRadius: radii.none,
            paddingVertical: 8,
          }}
        >
          <Feather name="plus" size={14} color={colors.onPrimary} />
          <Text
            size="xs"
            bold
            style={{
              color: colors.onPrimary,
              fontFamily: fonts.mono,
              textTransform: "uppercase",
              letterSpacing: 0.06,
            }}
          >
            Log food
          </Text>
        </Pressable>
        <Pressable
          onPress={() => void handleCopyYesterday()}
          accessibilityRole="button"
          accessibilityLabel="Copy yesterday's entries"
          className="flex-row items-center justify-center gap-1.5 px-4 active:opacity-80"
          style={{
            backgroundColor: colors.surface,
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            paddingVertical: 8,
          }}
        >
          <Feather name="copy" size={14} color={colors.primary} />
          <Text
            size="xs"
            bold
            style={{
              color: colors.text,
              fontFamily: fonts.mono,
              textTransform: "uppercase",
              letterSpacing: 0.06,
            }}
          >
            Copy yesterday
          </Text>
        </Pressable>
      </Box>
    </Box>
  )

  const dateChrome = (
    <Box
      className={`mb-3 border ${narrow ? "px-2 py-2" : "px-3 py-3"}`}
      style={{
        borderWidth: borders.width,
        borderColor: colors.border,
        borderStyle: "solid",
        borderRadius: radii.none,
        backgroundColor: colors.surface,
      }}
    >
      <View
        className={`flex-row items-center ${narrow ? "gap-1" : compact ? "gap-1.5" : "gap-2.5"}`}
      >
        <Box
          className={`min-w-0 flex-1 flex-row items-center ${narrow ? "gap-1" : compact ? "gap-1.5" : "gap-2.5"}`}
        >
          <Pressable
            onPress={() => setDateKeyTransition((d) => shiftDateKey(d, -1))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Previous day"
          >
            {({ pressed }) => (
              <Box
                className="items-center justify-center"
                style={{
                  width: narrow ? 32 : compact ? 38 : 42,
                  height: narrow ? 34 : compact ? 38 : 42,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderStyle: "solid",
                  borderRadius: radii.none,
                  backgroundColor: pressed ? `${colors.primary}20` : colors.surfaceAlt,
                  opacity: isPending ? 0.7 : 1,
                }}
              >
                <Feather
                  name="chevron-left"
                  size={narrow ? 16 : compact ? 18 : 20}
                  color={colors.text}
                />
              </Box>
            )}
          </Pressable>

          <Pressable
            onPress={() => setPickerOpen(true)}
            hitSlop={6}
            className="min-w-0 flex-1"
            accessibilityRole="button"
            accessibilityLabel={`${formatHeaderDate(dateKey)}. Tap to open calendar.`}
          >
            {({ pressed }) => (
              <Box
                className="w-full flex-row items-center justify-center"
                style={{
                  height: narrow ? 34 : compact ? 38 : 42,
                  paddingHorizontal: narrow ? 4 : compact ? 8 : 14,
                  gap: 5,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderStyle: "solid",
                  borderRadius: radii.none,
                  backgroundColor: pressed ? `${colors.primary}20` : colors.surfaceAlt,
                  overflow: "hidden",
                }}
              >
                {narrow ? null : (
                  <Feather name="calendar" size={compact ? 14 : 17} color={colors.primary} />
                )}
                <Text
                  size={compact ? "xs" : "sm"}
                  bold
                  numberOfLines={1}
                  isTruncated={true}
                  className="truncate text-center"
                  style={{
                    color: colors.text,
                    fontSize: narrow ? 11 : compact ? 12 : 15,
                    flexShrink: 1,
                    textAlign: "center",
                    fontFamily: fonts.mono,
                    textTransform: "uppercase",
                    letterSpacing: narrow ? 0 : 0.04,
                    ...(Platform.OS === "web"
                      ? ({
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        } as never)
                      : {}),
                  }}
                >
                  {compact ? formatCompactDate(dateKey) : formatHeaderDate(dateKey)}
                </Text>
              </Box>
            )}
          </Pressable>

          <Pressable
            onPress={() => setDateKeyTransition((d) => shiftDateKey(d, 1))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Next day"
          >
            {({ pressed }) => (
              <Box
                className="items-center justify-center"
                style={{
                  width: narrow ? 32 : compact ? 38 : 42,
                  height: narrow ? 34 : compact ? 38 : 42,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderStyle: "solid",
                  borderRadius: radii.none,
                  backgroundColor: pressed ? `${colors.primary}20` : colors.surfaceAlt,
                  opacity: isPending ? 0.7 : 1,
                }}
              >
                <Feather
                  name="chevron-right"
                  size={narrow ? 16 : compact ? 18 : 20}
                  color={colors.text}
                />
              </Box>
            )}
          </Pressable>

          {dateKey !== todayKey ? (
            <Pressable
              onPress={() => setDateKeyTransition(todayKey)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel="Back to today"
              accessibilityHint="Shows the diary for today"
            >
              {({ pressed }) => (
                <Box
                  className={`flex-row items-center justify-center ${narrow ? "gap-1 px-1.5" : "gap-1.5 px-2.5"}`}
                  style={{
                    height: narrow ? 34 : compact ? 38 : 42,
                    borderWidth: borders.width,
                    borderColor: colors.primary,
                    borderStyle: "solid",
                    borderRadius: radii.none,
                    backgroundColor: pressed ? `${colors.primary}D9` : colors.primary,
                  }}
                >
                  <Feather
                    name="corner-up-left"
                    size={narrow ? 12 : compact ? 14 : 16}
                    color={colors.onPrimary}
                  />
                  <Text
                    size="2xs"
                    bold
                    className="font-mono uppercase tracking-widest"
                    style={{
                      color: colors.onPrimary,
                      fontFamily: fonts.mono,
                      letterSpacing: 0.06,
                    }}
                  >
                    Today
                  </Text>
                </Box>
              )}
            </Pressable>
          ) : streak > 0 ? (
            <Box
              className={`flex-row items-center justify-center ${narrow ? "gap-1 px-1.5" : "gap-1.5 px-2.5"}`}
              style={{
                height: narrow ? 34 : compact ? 38 : 42,
                borderWidth: borders.width,
                borderColor: colors.border,
                borderStyle: "solid",
                borderRadius: radii.none,
                backgroundColor: colors.warning,
              }}
              accessibilityRole="text"
              accessibilityLabel={`${streak} day logging streak`}
            >
              <MaterialCommunityIcons
                name="fire"
                size={narrow ? 14 : compact ? 16 : 18}
                color={colors.onWarning}
              />
              <Text
                size={compact ? "xs" : "sm"}
                bold
                className="font-tabular leading-none"
                style={{
                  color: colors.onWarning,
                  fontFamily: fonts.mono,
                  fontWeight: "700",
                }}
              >
                {streak}
              </Text>
            </Box>
          ) : null}
        </Box>

        {authenticated && !isDemo ? (
          <Pressable
            onPress={() => load({ force: true })}
            disabled={importing || refreshing}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Refresh from YAZIO"
          >
            {({ pressed }) => (
              <Box
                className="items-center justify-center"
                style={{
                  width: narrow ? 32 : compact ? 38 : 42,
                  height: narrow ? 34 : compact ? 38 : 42,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderStyle: "solid",
                  borderRadius: radii.none,
                  backgroundColor: pressed ? `${colors.primary}20` : colors.surfaceAlt,
                }}
              >
                <Feather
                  name="download-cloud"
                  size={narrow ? 14 : compact ? 16 : 18}
                  color={importing ? colors.textMuted : colors.primary}
                />
              </Box>
            )}
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => setCopyPickerOpen(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Copy from another date"
        >
          {({ pressed }) => (
            <Box
              className="items-center justify-center"
              style={{
                width: narrow ? 32 : compact ? 38 : 42,
                height: narrow ? 34 : compact ? 38 : 42,
                borderWidth: borders.width,
                borderColor: colors.border,
                borderStyle: "solid",
                borderRadius: radii.none,
                backgroundColor: pressed ? `${colors.primary}20` : colors.surfaceAlt,
              }}
            >
              <Feather name="copy" size={narrow ? 14 : compact ? 16 : 18} color={colors.primary} />
            </Box>
          )}
        </Pressable>
      </View>
    </Box>
  )

  const summaryCard = (
    <Card
      variant="elevated"
      className="mb-3 overflow-hidden border p-0"
      style={{
        borderWidth: borders.width,
        borderColor: colors.border,
        borderRadius: radii.none,
        borderTopWidth: 5,
        borderTopColor: colors.primary,
      }}
    >
      <Box
        className={`flex-row items-center justify-between gap-2 ${narrow ? "px-3 py-2.5" : "px-4 py-3"}`}
        style={{
          backgroundColor: `${colors.primary}14`,
          borderBottomWidth: borders.width,
          borderBottomColor: colors.border,
          minHeight: narrow ? 46 : 52,
        }}
      >
        <Text
          size="sm"
          bold
          numberOfLines={1}
          className="shrink-0"
          maxFontSizeMultiplier={1.8}
          style={{
            fontFamily: fonts.mono,
            fontSize: narrow ? 12 : undefined,
            letterSpacing: narrow ? 0.04 : 0.08,
            color: colors.primary,
          }}
        >
          Calories today
        </Text>
        <Text
          size="sm"
          bold
          className="font-tabular min-w-0 shrink text-right"
          maxFontSizeMultiplier={1.8}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          style={{
            fontFamily: fonts.mono,
            fontSize: narrow ? 12 : undefined,
            letterSpacing: narrow ? 0.02 : 0.04,
            color: colors.textMuted,
          }}
        >
          {formatThousands(Math.round(totals.kcal))} /{" "}
          {formatThousands(Math.round(settings.calorie_goal))} KCAL
        </Text>
      </Box>
      <Box className="items-center px-4 pb-1 pt-5">
        <CalorieRing
          consumed={totals.kcal}
          goal={settings.calorie_goal}
          protein={totals.protein}
          carbs={totals.carbs}
          fat={totals.fat}
          size={isLarge ? 224 : isWide ? 208 : width < 380 ? 200 : 208}
          onSwipeLeft={() => setDateKeyTransition((d) => shiftDateKey(d, 1))}
          onSwipeRight={() => setDateKeyTransition((d) => shiftDateKey(d, -1))}
        />
      </Box>

      <MacroBar
        protein={totals.protein}
        carbs={totals.carbs}
        fat={totals.fat}
        proteinGoal={settings.protein_goal}
        carbsGoal={settings.carbs_goal}
        fatGoal={settings.fat_goal}
      />

      {summary && summary.steps > 0 ? (
        <Box
          className="flex-row items-center justify-center gap-2 border-t border-outline-200 px-4 py-3"
          style={{ backgroundColor: `${colors.snack}12`, minHeight: 48 }}
        >
          <Feather name="activity" size={16} color={colors.snack} />
          <Text
            size="sm"
            bold
            className="font-mono uppercase tracking-widest"
            style={{ letterSpacing: 0.06, color: colors.snack }}
          >
            {formatThousands(summary.steps)} steps
          </Text>
        </Box>
      ) : null}
    </Card>
  )

  const waterAccent = colors.water ?? colors.primary
  const weightAccent = colors.weight ?? colors.primary

  const stackHydration = width < 360

  const hydrationRow = (
    <Box
      className={`mb-3 ${stackHydration ? "flex-col gap-2" : `flex-row ${compact ? "gap-2" : "gap-2.5"}`}`}
    >
      <Box
        className={`min-w-0 flex-1 justify-between rounded-none border ${compact ? "gap-2 p-2" : "gap-2.5 p-2.5"}`}
        style={{
          borderWidth: borders.width,
          borderColor: colors.border,
          borderRadius: radii.none,
          borderTopWidth: 4,
          borderTopColor: waterAccent,
          backgroundColor: `${waterAccent}14`,
        }}
      >
        <Pressable
          onPress={() => setLogWaterOpen(true)}
          className="min-w-0 flex-row items-center gap-2 active:opacity-80"
          accessibilityRole="button"
          accessibilityHint="Opens water logging"
        >
          <Box
            className="shrink-0 items-center justify-center rounded-none"
            style={{
              width: compact ? 38 : 44,
              height: compact ? 38 : 44,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
              backgroundColor: waterAccent,
            }}
          >
            <Feather name="droplet" size={compact ? 16 : 18} color={colors.onPrimary} />
          </Box>
          <Box className="min-w-0 flex-1">
            <Text
              size="sm"
              bold
              numberOfLines={1}
              className="font-tabular"
              style={{ color: waterAccent }}
            >
              {formatWaterAmount(waterIntake, settings.units)}
            </Text>
            <Text
              size="2xs"
              numberOfLines={1}
              className="font-mono uppercase tracking-widest"
              style={{ color: colors.textMuted }}
            >
              {waterGoal > 0 ? `/ ${formatWaterAmount(waterGoal, settings.units)}` : "Water"}
            </Text>
          </Box>
        </Pressable>
        <Pressable
          onPress={() => void handleQuickWater(250)}
          hitSlop={6}
          className="cursor-pointer flex-row items-center justify-center gap-1 rounded-none border px-2 hover:opacity-90 active:opacity-80"
          style={{
            minHeight: 36,
            height: 36,
            borderWidth: borders.width,
            borderColor: colors.border,
            backgroundColor: waterAccent,
            borderRadius: radii.none,
          }}
          accessibilityRole="button"
          accessibilityHint={`Quick adds ${formatWaterAmount(250, settings.units)} of water`}
        >
          <Text
            size="2xs"
            bold
            numberOfLines={1}
            className="font-mono uppercase leading-none tracking-widest"
            style={{ color: colors.onPrimary, letterSpacing: 0.06 }}
          >
            +
            {settings.units === "imperial"
              ? `${formatNumber(waterFromMl(250, settings.units))} fl oz`
              : "250 ml"}
          </Text>
        </Pressable>
      </Box>
      <Pressable
        onPress={() => setLogWeightOpen(true)}
        className={`min-w-0 flex-1 cursor-pointer justify-between rounded-none border hover:bg-background-100 active:bg-background-100 ${compact ? "gap-2 p-2" : "gap-2.5 p-2.5"}`}
        style={{
          borderWidth: borders.width,
          borderColor: colors.border,
          borderRadius: radii.none,
          borderTopWidth: 4,
          borderTopColor: weightAccent,
          backgroundColor: `${weightAccent}14`,
        }}
        accessibilityRole="button"
        accessibilityLabel={
          displayedWeight != null
            ? `${formatWeight(displayedWeight, settings.units)} ${weightHistory.length > 1 ? `${weightHistory.length} WEIGH-INS` : weightHistory.length === 1 ? "1 WEIGH-IN" : "TAP TO LOG"}`
            : "TAP TO LOG WEIGHT"
        }
      >
        <View className="w-full flex-row items-center gap-2">
          <Box
            className="shrink-0 items-center justify-center rounded-none"
            style={{
              width: compact ? 38 : 44,
              height: compact ? 38 : 44,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
              backgroundColor: weightAccent,
            }}
          >
            <Feather name="activity" size={compact ? 16 : 18} color={colors.onPrimary} />
          </Box>
          <Box className="min-w-0 flex-1">
            <Text
              size="sm"
              bold
              numberOfLines={1}
              className="font-tabular"
              style={{ color: weightAccent }}
            >
              {displayedWeight != null ? formatWeight(displayedWeight, settings.units) : "-"}
            </Text>
            <Text
              size="2xs"
              numberOfLines={1}
              className="font-mono uppercase tracking-widest"
              style={{ color: colors.textMuted, fontSize: 11, letterSpacing: 0.06 }}
            >
              {weightHistory.length >= 2
                ? `${weightHistory.length} entries`
                : weightHistory.length === 1
                  ? "1 weigh-in"
                  : "Tap to log"}
            </Text>
          </Box>
        </View>
        {weightHistory.length >= 2 ? (
          <View className="flex-row items-end gap-1" style={{ height: 22 }}>
            {(() => {
              const vals = weightHistory.slice(-7).map((w) => w.weight_kg)
              const min = Math.min(...vals)
              const max = Math.max(...vals)
              const range = max - min || 1
              return vals.map((v, i) => {
                const h = 6 + ((v - min) / range) * 14
                const isLast = i === vals.length - 1
                return (
                  <View
                    key={i}
                    style={{
                      flex: 1,
                      height: h,
                      backgroundColor: isLast ? weightAccent : `${weightAccent}55`,
                      borderWidth: borders.widthThin,
                      borderColor: isLast ? weightAccent : `${weightAccent}40`,
                      borderRadius: radii.none,
                    }}
                  />
                )
              })
            })()}
          </View>
        ) : null}
      </Pressable>
    </Box>
  )

  return (
    <Box className="flex-1" style={{ backgroundColor: colors.background }}>
      <DemoBanner
        visible={isDemo}
        resetting={demoResetting}
        onReset={handleResetDemo}
        onExit={handleExitDemo}
      />
      <OfflineBanner visible={!yazioAvailable} />
      <SyncQueueBanner
        pendingCount={authenticated && settings.yazio_sync_enabled === 1 ? pendingSync : 0}
        syncing={syncingQueue}
        onSync={() => void handleSyncQueue()}
      />
      <PageContainer variant={isWide ? "wide" : "default"} className="flex-1">
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          }
          contentContainerClassName={`w-full ${isWide ? (isLarge ? "p-6 pb-24" : "p-5 pb-20") : width < layout.breakpointMedium ? "max-w-[720px] self-center p-3 pb-24" : "max-w-[720px] self-center p-3 pb-56"}`}
          style={{ paddingTop: spacing.xs }}
        >
          {isWide ? (
            <Box className={`w-full flex-row items-start ${isLarge ? "gap-6" : "gap-5"}`}>
              <Box
                className={`${isLarge ? "w-[400px]" : "w-[380px]"} shrink-0 gap-4`}
                style={
                  isWide && Platform.OS === "web"
                    ? ({ position: "sticky", top: 0, alignSelf: "flex-start" } as never)
                    : undefined
                }
              >
                {dateChrome}
                {summaryCard}
                {hydrationRow}
              </Box>
              <Box className="min-w-0 flex-1">
                {entries.length === 0 && !isInitialLoading ? emptyDiaryCard("arrow-up") : null}
                <Box
                  className={isLarge ? "gap-4" : "gap-3.5"}
                  style={
                    Platform.OS === "web"
                      ? ({
                          display: "grid",
                          gridTemplateColumns: isLarge
                            ? "repeat(auto-fit, minmax(340px, 1fr))"
                            : "repeat(auto-fit, minmax(320px, 1fr))",
                          gap: isLarge ? 16 : 14,
                        } as never)
                      : undefined
                  }
                >
                  {renderMealSections(true)}
                </Box>
              </Box>
            </Box>
          ) : (
            <>
              {dateChrome}
              {summaryCard}
              {hydrationRow}
              {entries.length === 0 && !isInitialLoading ? emptyDiaryCard("arrow-down") : null}
              {/* Medium band (600-899): two meal columns fit, so sections
                  share rows instead of stacking full width. The wrap parent
                  is required: 48%-basis children do nothing in a column. */}
              {width >= layout.breakpointMedium ? (
                <Box className="w-full flex-row flex-wrap gap-2">{renderMealSections(true)}</Box>
              ) : (
                renderMealSections()
              )}
            </>
          )}
        </ScrollView>
      </PageContainer>

      {isWide && Platform.OS === "web" ? (
        <Pressable
          onPress={() => setShowShortcuts(true)}
          accessibilityRole="button"
          accessibilityLabel="Show keyboard shortcuts"
          style={{
            position: "absolute",
            bottom: isLarge ? 96 : 88,
            right: 24,
            borderWidth: borders.width,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 12,
            paddingVertical: 7,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Text
            size="2xs"
            bold
            style={{ fontFamily: fonts.mono, letterSpacing: 0.06, color: colors.textMuted }}
          >
            ? Shortcuts
          </Text>
        </Pressable>
      ) : null}

      <Modal
        visible={showShortcuts}
        transparent
        animationType="fade"
        onRequestClose={() => setShowShortcuts(false)}
        {...(Platform.OS === "android"
          ? { statusBarTranslucent: true, hardwareAccelerated: true }
          : {})}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.45)",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setShowShortcuts(false)}
            accessibilityRole="button"
            accessibilityLabel="Close shortcuts"
          />
          <View style={{ width: "100%", maxWidth: 420 }}>
            <Pressable
              onPress={() => setShowShortcuts(false)}
              accessibilityRole="button"
              accessibilityLabel="Close shortcuts dialog"
              style={{
                width: "100%",
                maxWidth: 420,
                backgroundColor: colors.surface,
                borderWidth: borders.width,
                borderColor: colors.border,
                padding: 16,
                gap: 12,
              }}
            >
              <Box className="flex-row items-center justify-between">
                <Text size="sm" bold style={{ fontFamily: fonts.mono, letterSpacing: 0.04 }}>
                  Keyboard shortcuts
                </Text>
                <Feather name="x" size={16} color={colors.textMuted} />
              </Box>
              <Box className="gap-2">
                {[
                  ["← →", "Previous / next day"],
                  ["N", "New entry"],
                  ["1 2 3 4", "Breakfast Lunch Dinner Snack"],
                  ["W", "Log water"],
                  ["E", "Log weight"],
                  ["C", "Copy from date"],
                  ["R", "Refresh from YAZIO"],
                  ["?", "Toggle this help"],
                  ["Esc", "Close dialog"],
                ].map(([k, v]) => (
                  <Box key={k} className="flex-row items-center justify-between gap-4">
                    <Box
                      className="rounded-none border px-2 py-1"
                      style={{
                        backgroundColor: colors.surfaceAlt,
                        borderWidth: borders.widthThin,
                        borderColor: colors.border,
                      }}
                    >
                      <Text size="xs" bold style={{ fontFamily: fonts.mono }}>
                        {k}
                      </Text>
                    </Box>
                    <Text size="xs" style={{ fontFamily: fonts.mono, color: colors.textMuted }}>
                      {v}
                    </Text>
                  </Box>
                ))}
              </Box>
              <Text size="xs" style={{ fontFamily: fonts.mono, color: colors.textMuted }}>
                Shortcuts work when no input is focused and no modal is open.
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <DatePickerModal
        visible={pickerOpen}
        dateKey={dateKey}
        onSelect={(key) => setDateKeyTransition(key)}
        onClose={() => setPickerOpen(false)}
      />

      <CopyFromDateModal
        visible={copyPickerOpen}
        targetDateKey={dateKey}
        initialDateKey={shiftDateKey(dateKey, -1)}
        onCopy={handleCopyFromPreview}
        onClose={() => setCopyPickerOpen(false)}
      />

      <LogWeightModal
        visible={logWeightOpen}
        onClose={() => setLogWeightOpen(false)}
        onSaved={() => load({ quiet: true })}
      />

      <LogWaterModal
        visible={logWaterOpen}
        initialDateKey={dateKey}
        onClose={() => setLogWaterOpen(false)}
        onSaved={() => load({ quiet: true })}
      />

      <MealSlotModal
        visible={logSlotOpen}
        title="Log food into…"
        initialDateKey={dateKey}
        onSelect={(slot, targetDate) => {
          setLogSlotOpen(false)
          router.push({
            pathname: "/log-meal",
            params: { meal: slot, date: targetDate },
          })
        }}
        onClose={() => setLogSlotOpen(false)}
      />

      {!keyboardVisible ? (
        <FabCluster
          bottomOffset={isWide ? (isLarge ? 28 : 24) : insets.bottom + 16}
          insetX={isWide ? 24 : 12}
          right={
            <Fab
              size="md"
              icon="plus"
              label="Log food"
              onPress={() => setLogSlotOpen(true)}
              accessibilityLabel="Log food into diary"
            />
          }
        />
      ) : null}
    </Box>
  )
}
