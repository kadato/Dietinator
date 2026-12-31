import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react"
import {
  ActivityIndicator,
  AppState,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native"
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router"
import { Feather } from "@expo/vector-icons"
import { CalorieRing } from "@/components/CalorieRing"
import { StreakKey } from "@/components/StreakKey"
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
import { Plate } from "@/components/Plate"
import { mixColors } from "@/utils/color"
import { useApp, useYazioAvailability } from "@/context/AppContext"
import { useNetwork } from "@/context/NetworkContext"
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
import { getRecentWeightEntries } from "@/db/weight"
import { addWaterEntry, deleteWaterEntry, getWaterTotalForDate } from "@/db/water"
import { getLoggedDates } from "@/db/stats"
import { computeLogStreakFromDates } from "@/utils/adherence"
import { confirmAction } from "@/utils/confirm"
import {
  shiftDateKey,
  toDateKey,
  formatDisplayDate,
  formatHeaderDate,
  formatCompactDate,
} from "@/utils/date"
import { sumNutrients } from "@/utils/nutrients"
import { formatWaterAmount, formatWeight } from "@/utils/units"
import { formatThousands } from "@/utils/format"
import { MEAL_TYPES } from "@/utils/meals"
import { useLayout } from "@/hooks/useLayout"
import { useTheme } from "@/hooks/useTheme"
import { useEscapeToClose } from "@/hooks/useEscapeToClose"
import { useKeyboardHeight } from "@/hooks/useKeyboardVisible"
import {
  spacing,
  layout,
  fonts,
  borders,
  radii,
  voltOf,
  onVoltOf,
  plateShadow,
  type ColorPalette,
} from "@/theme"
import { IconWell } from "@/components/IconWell"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { Card } from "@ui/card"

// Delays between quiet automatic retries after a failed YAZIO import. A cold
// start on the phone often loses the first round-trip while the network stack
// wakes; later retries cover a hung YAZIO endpoint or a slow reconnect.
const IMPORT_RETRY_DELAYS_MS = [5000, 15000, 30000]

function DateBarKey({
  colors,
  icon,
  accessibilityLabel,
  onPress,
  iconSize = 18,
  iconColor,
  disabled = false,
  busy = false,
  accessibilityState,
  opacity = 1,
}: {
  colors: ColorPalette
  icon: keyof typeof Feather.glyphMap
  accessibilityLabel: string
  onPress: () => void
  iconSize?: number
  iconColor?: string
  disabled?: boolean
  busy?: boolean
  accessibilityState?: { busy?: boolean }
  opacity?: number
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
    >
      {({ pressed }) => (
        <Box
          className="items-center justify-center"
          style={{
            width: 44,
            height: 52,
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: pressed ? `${colors.primary}20` : colors.surface,
            opacity,
            transform: pressed ? [{ translateX: 3 }, { translateY: 3 }] : undefined,
          }}
        >
          {busy ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Feather name={icon} size={iconSize} color={iconColor ?? colors.primary} />
          )}
        </Box>
      )}
    </Pressable>
  )
}

export default function TodayScreen() {
  const router = useRouter()
  const { todayAction } = useLocalSearchParams<{ todayAction?: string }>()
  const { settings, authenticated, isDemo, refreshSettings, refreshAuth } = useApp()
  const { yazioAvailable, setYazioAvailable } = useYazioAvailability()
  const { isOnline } = useNetwork()
  const { showError, showWarning, showUndo, showSuccess } = useToast()
  const { colors } = useTheme()
  const { isWide, isLarge, isXl, width } = useLayout()
  const { height: windowHeight } = useWindowDimensions()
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
  const [showImportProgress, setShowImportProgress] = useState(false)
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
  // Keyboard visibility hides the FAB on web and gates the web shortcuts.
  // Track it on web only so native keyboard toggles do not re-render the diary.
  const keyboardVisible = useKeyboardHeight({ enabled: Platform.OS === "web" }).isKeyboardVisible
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
  const importProgressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const syncingQueueRef = useRef(false)
  const loadRef = useRef<
    ((options?: { quiet?: boolean; force?: boolean; attempt?: number }) => Promise<void>) | null
  >(null)
  const focusedRef = useRef(false)
  const importFailedRef = useRef(false)
  const isOnlineRef = useRef(isOnline)
  const previousOnlineRef = useRef(isOnline)
  const yazioAvailableRef = useRef(yazioAvailable)
  const dateKeyRef = useRef(dateKey)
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

  const handleSyncQueue = useCallback(
    async (options?: { silent?: boolean }) => {
      if (syncingQueueRef.current) return
      syncingQueueRef.current = true
      setSyncingQueue(true)
      const silent = options?.silent === true
      try {
        const synced = await syncPendingEntries()
        const remaining = await countUnsyncedEntries()
        setPendingSync(remaining)
        if (silent) return
        if (synced > 0) {
          showSuccess(synced === 1 ? "Synced 1 entry." : `Synced ${synced} entries.`, "Sync")
        } else if (remaining > 0) {
          showWarning("Still waiting. Check your connection and try again.", "Sync")
        } else {
          showSuccess("Everything is synced.", "Sync")
        }
      } catch (error) {
        if (!silent) showError(error, "Could not sync entries.")
      } finally {
        syncingQueueRef.current = false
        setSyncingQueue(false)
      }
    },
    [showError, showSuccess, showWarning],
  )

  const load = useCallback(
    async (options?: { quiet?: boolean; force?: boolean; attempt?: number }) => {
      const token = ++loadTokenRef.current
      const isCurrent = () => loadTokenRef.current === token
      const attempt = options?.attempt ?? 0
      if (importRetryTimerRef.current) {
        clearTimeout(importRetryTimerRef.current)
        importRetryTimerRef.current = null
      }
      if (importProgressTimerRef.current) {
        clearTimeout(importProgressTimerRef.current)
        importProgressTimerRef.current = null
      }
      // A new load always owns the progress indicator. Quiet loads stay dark
      // until the round-trip crosses the 400ms threshold below, so a pending
      // spinner from a superseded manual refresh cannot stick around.
      setShowImportProgress(!options?.quiet)
      // 1. Local first. The diary renders from SQLite before any network is
      //  touched. Stale nutrient values are refined in the background below.
      let list: DiaryEntry[]
      try {
        const [diaryEntries, water, recentWeights, pending] = await Promise.all([
          getDiaryEntriesForDate(dateKey, { remote: false }),
          getWaterTotalForDate(dateKey),
          getRecentWeightEntries(7),
          countUnsyncedEntries(),
        ])
        if (!isCurrent()) return
        list = diaryEntries
        setEntries(list)
        setLocalWeight(recentWeights[0] ?? null)
        setDayWaterMl(water)
        setWeightHistory(recentWeights.slice().reverse())
        setPendingSync(pending)
        // The streak depends only on which days up to today hold entries.
        // Cache per day plus today's entry count so tab focus never re-scans
        // a year of history just to repaint one number.
        const today = toDateKey()
        const cached = streakCacheRef.current
        const todayCount = dateKey === today ? list.length : undefined
        if (
          !cached ||
          cached.day !== today ||
          (todayCount !== undefined && todayCount !== cached.count)
        ) {
          const loggedDates = await getLoggedDates(shiftDateKey(today, -365))
          if (!isCurrent()) return
          setStreak(computeLogStreakFromDates(loggedDates, today))
          streakCacheRef.current = { day: today, count: todayCount ?? -1 }
        }
      } catch (error) {
        if (isCurrent()) {
          setShowImportProgress(false)
          showError(error, "Could not load diary for this day.")
        }
        return
      } finally {
        if (isCurrent()) setIsInitialLoading(false)
      }

      // 2. Background. Apply any changes external AI agents made through
      //  the /mcp endpoint, web only, then import from YAZIO. Never blocks
      //  the render. Local rows painted first above, and a quiet local
      //  re-read surfaces agent edits once applied.
      await pullAgentChanges().catch(() => undefined)
      if (!isCurrent()) return
      try {
        const afterAgents = await getDiaryEntriesForDate(dateKey, { remote: false })
        if (isCurrent()) setEntries(afterAgents)
      } catch {
        // Local re-read is best-effort; the next focus reloads anyway.
      }
      if (!authenticated) {
        if (isCurrent()) setShowImportProgress(false)
        return
      }
      if (!isCurrent()) return
      if (options?.quiet) {
        // Background imports stay quiet on fast connections. Show progress
        // only if the round-trip takes long enough to notice.
        importProgressTimerRef.current = setTimeout(() => {
          importProgressTimerRef.current = null
          if (loadTokenRef.current === token) setShowImportProgress(true)
        }, 400)
      }
      try {
        const result = await importDiaryFromYazio(dateKey, { force: options?.force })
        if (!isCurrent()) return
        const failed = Boolean(result.error)
        const today = toDateKey()
        const shouldRefreshStreak = !failed && result.imported > 0 && dateKey === today
        // Read the post-import state once. The import already refreshed this
        // date (and saved product details), so read SQLite without another
        // remote enrichment pass. Failed imports skip the remote pass too
        // while YAZIO is unreachable.
        const [updatedEntries, updatedWater, loggedDates] = await Promise.all([
          getDiaryEntriesForDate(dateKey, { remote: false }),
          getWaterTotalForDate(dateKey),
          shouldRefreshStreak ? getLoggedDates(shiftDateKey(today, -365)) : Promise.resolve(null),
        ])
        if (!isCurrent()) return
        // Apply every post-import result in one batch so the diary repaints
        // once and keeps the last known goals/summary when the import failed.
        if (!failed) {
          setMealGoals(result.mealGoals)
          setSummary(result.summary)
        }
        setEntries(updatedEntries)
        setDayWaterMl(updatedWater)
        if (loggedDates) {
          setStreak(computeLogStreakFromDates(loggedDates, today))
          streakCacheRef.current = { day: today, count: updatedEntries.length }
        }
        if (failed) {
          importFailedRef.current = true
          // Keep the first cold-start failure quiet while the device is online
          // and a retry is queued, so a transient network blip does not flash
          // the offline banner. Offline or repeated failures show it at once.
          if (!isOnlineRef.current || attempt > 0 || !options?.quiet) {
            setYazioAvailable(false)
          }
        } else {
          importFailedRef.current = false
          setYazioAvailable(true)
        }
        if (failed) {
          // Retry quietly with backoff instead of leaving the banner up until
          // the user pulls to refresh. The token check drops a pending retry
          // when a newer load (date change, refocus) replaced this one.
          const delay = IMPORT_RETRY_DELAYS_MS[attempt]
          if (delay !== undefined) {
            // Equal jitter within [delay/2, delay] so reconnect retries never
            // synchronize across tabs/sessions.
            const jitteredDelay = Math.round(delay * (0.5 + Math.random() * 0.5))
            importRetryTimerRef.current = setTimeout(() => {
              importRetryTimerRef.current = null
              if (loadTokenRef.current === token && focusedRef.current) {
                void loadRef.current?.({ quiet: true, force: true, attempt: attempt + 1 })
              }
            }, jitteredDelay)
          }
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
        if (isCurrent()) {
          if (importProgressTimerRef.current) {
            clearTimeout(importProgressTimerRef.current)
            importProgressTimerRef.current = null
          }
          setShowImportProgress(false)
        }
      }
    },
    [authenticated, dateKey, setYazioAvailable, showError, showWarning],
  )

  useEffect(() => {
    loadRef.current = load
  }, [load])

  useEffect(() => {
    isOnlineRef.current = isOnline
  }, [isOnline])

  useEffect(() => {
    yazioAvailableRef.current = yazioAvailable
  }, [yazioAvailable])

  useEffect(() => {
    dateKeyRef.current = dateKey
  }, [dateKey])

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true
      const today = toDateKey()
      const clearRetry = () => {
        if (importRetryTimerRef.current) {
          clearTimeout(importRetryTimerRef.current)
          importRetryTimerRef.current = null
        }
      }
      if (dateKey === lastKnownTodayRef.current && today !== lastKnownTodayRef.current) {
        // Follow midnight. The effect re-runs with the new dateKey and loads
        // the new day, so skip the stale load for yesterday.
        lastKnownTodayRef.current = today
        setDateKey(today)
        return () => {
          focusedRef.current = false
          clearRetry()
        }
      }
      lastKnownTodayRef.current = today
      startTransition(() => {
        const retryFailed = importFailedRef.current || !yazioAvailableRef.current
        void load({ quiet: true, force: retryFailed })
      })
      return () => {
        focusedRef.current = false
        clearRetry()
      }
    }, [dateKey, load]),
  )

  // Recover when connectivity returns: flush pending diary rows quietly and
  // retry a failed import so the offline banner clears on its own, also when
  // the app comes back to the foreground or the user pulls to refresh.
  useEffect(() => {
    const wasOnline = previousOnlineRef.current
    previousOnlineRef.current = isOnline
    if (!isOnline || wasOnline) return
    if (focusedRef.current && (importFailedRef.current || !yazioAvailableRef.current)) {
      void loadRef.current?.({ quiet: true, force: true })
    }
  }, [isOnline])

  // Flush the outbound queue silently whenever connectivity is available and
  // local rows are still waiting. This covers reconnect, cold start online
  // after an offline session, and a new failed push without any taps/toasts.
  useEffect(() => {
    if (!isOnline || !authenticated || settings.yazio_sync_enabled !== 1 || pendingSync <= 0) {
      return
    }
    // Defer past this effect so the silent sync does not synchronously queue
    // state updates inside the effect body.
    const syncTimer = setTimeout(() => {
      void handleSyncQueue({ silent: true })
    }, 0)
    return () => clearTimeout(syncTimer)
  }, [authenticated, handleSyncQueue, isOnline, pendingSync, settings.yazio_sync_enabled])

  useEffect(() => {
    let currentState = AppState.currentState
    const subscription = AppState.addEventListener("change", (nextState) => {
      const returning = currentState !== "active" && nextState === "active"
      currentState = nextState
      if (!returning || !focusedRef.current) return
      const today = toDateKey()
      if (dateKeyRef.current === lastKnownTodayRef.current && today !== lastKnownTodayRef.current) {
        lastKnownTodayRef.current = today
        setDateKey(today)
        return
      }
      if (importFailedRef.current || !yazioAvailableRef.current) {
        void loadRef.current?.({ quiet: true, force: true })
      }
    })
    return () => subscription.remove()
  }, [])

  // Background pushes finish after the focus load, so refresh the pending
  // count when the queue changes instead of polling it.
  useEffect(() => subscribeToSyncQueue(() => void refreshPendingSync()), [refreshPendingSync])

  useEffect(() => {
    return () => {
      if (importRetryTimerRef.current) clearTimeout(importRetryTimerRef.current)
      if (importProgressTimerRef.current) clearTimeout(importProgressTimerRef.current)
    }
  }, [])

  const [showShortcuts, setShowShortcuts] = useState(false)
  useEscapeToClose(showShortcuts, () => setShowShortcuts(false))

  // Rail keys on wide screens land here: the tab bar navigates to Today
  // with a todayAction param. Open the matching sheet once per param value
  // (adjusted during render), and clear the param in an effect so a tab
  // switch or remount does not reopen the sheet.
  const [handledTodayAction, setHandledTodayAction] = useState<string | undefined>(undefined)
  if (todayAction && todayAction !== handledTodayAction) {
    setHandledTodayAction(todayAction)
    if (todayAction.startsWith("log-food-")) setLogSlotOpen(true)
    else if (todayAction.startsWith("shortcuts-")) setShowShortcuts(true)
  }
  useEffect(() => {
    if (todayAction) router.setParams({ todayAction: undefined })
  }, [todayAction, router])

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
        if (
          pickerOpen ||
          copyPickerOpen ||
          logWeightOpen ||
          logWaterOpen ||
          logSlotOpen ||
          showShortcuts
        ) {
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
      showShortcuts,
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
              showUndo(`"${entry.food_name}" removed.`, async () => {
                try {
                  await restoreFoodEntry(entry)
                  await loadRef.current?.({ quiet: true })
                } catch (error) {
                  showError(error, "Could not restore entry.")
                }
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
          return
        }
        if (event.key === "?" || (event.key === "/" && event.shiftKey)) {
          event.preventDefault()
          setShowShortcuts((v) => !v)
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

  const renderMealSections = (mode: "full" | "grid" | "wrap" = "full") =>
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
          onSaveAsMeal={(slot) =>
            router.push({ pathname: "/meal-builder", params: { meal: slot, date: dateKey } })
          }
        />
      )
      if (mode === "wrap") {
        return (
          <View key={meal} className="min-w-0" style={{ flexBasis: "48%", flexGrow: 1 }}>
            {section}
          </View>
        )
      }
      if (mode === "grid") {
        return (
          <View key={meal} className="min-w-0">
            {section}
          </View>
        )
      }
      return section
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
      await loadRef.current?.({ quiet: true })
      showUndo(`${formatWaterAmount(amount, settings.units)} water added.`, async () => {
        try {
          await deleteWaterEntry(entry.id)
          await loadRef.current?.({ quiet: true })
        } catch (error) {
          showError(error, "Could not undo water.")
        }
      })
    } catch (error) {
      showError(error, "Could not log water.")
    }
  }

  const todayKey = toDateKey()

  const emptyDiaryCard = (arrow: "arrow-up" | "arrow-down") => (
    <Plate style={{ marginBottom: 12, marginRight: 4 }}>
      <Box
        className="gap-2 overflow-hidden border px-4 py-3"
        style={{
          borderWidth: borders.width,
          borderColor: colors.primary,
          // Opaque blend: direct child of Plate, alpha would composite over
          // the ink plate sheet and bury the text.
          backgroundColor: mixColors(colors.surface, colors.primary, 0.06),
          borderRadius: radii.none,
        }}
      >
        <Box className="flex-row items-center gap-2">
          <IconWell icon={arrow} accent={colors.primary} size={28} tone="tint" />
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
            className="flex-row items-center justify-center gap-1.5 px-4 active:bg-background-100"
            style={{
              ...plateShadow(colors),
              backgroundColor: colors.primary,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
              minHeight: 44,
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
            className="flex-row items-center justify-center gap-1.5 px-4 active:bg-background-100"
            style={{
              backgroundColor: colors.surface,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
              minHeight: 44,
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
    </Plate>
  )

  const prevDayButton = (
    <DateBarKey
      colors={colors}
      icon="chevron-left"
      accessibilityLabel="Previous day"
      onPress={() => setDateKeyTransition((d) => shiftDateKey(d, -1))}
      iconSize={narrow ? 16 : compact ? 18 : 20}
      iconColor={colors.text}
      opacity={isPending ? 0.7 : 1}
    />
  )

  const dateButton = (
    <Pressable
      onPress={() => setPickerOpen(true)}
      className="min-w-0 flex-1"
      accessibilityRole="button"
      accessibilityLabel={`${formatHeaderDate(dateKey)}. Tap to open calendar.`}
    >
      {({ pressed }) => (
        <Box
          className="w-full flex-row items-center justify-center"
          style={{
            height: 52,
            paddingHorizontal: narrow ? 4 : compact ? 8 : 14,
            gap: 5,
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: pressed ? colors.primaryStrong : colors.primary,
            overflow: "hidden",
            transform: pressed ? [{ translateX: 3 }, { translateY: 3 }] : undefined,
          }}
        >
          {narrow ? null : (
            <Feather name="calendar" size={compact ? 15 : 18} color={colors.onPrimary} />
          )}
          <Text
            size={compact ? "xs" : "sm"}
            bold
            numberOfLines={1}
            isTruncated={true}
            className="truncate text-center"
            style={{
              color: colors.onPrimary,
              fontSize: narrow ? 13 : compact ? 13 : 16,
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
  )

  const nextDayButton = (
    <DateBarKey
      colors={colors}
      icon="chevron-right"
      accessibilityLabel="Next day"
      onPress={() => setDateKeyTransition((d) => shiftDateKey(d, 1))}
      iconSize={narrow ? 16 : compact ? 18 : 20}
      iconColor={colors.text}
      opacity={isPending ? 0.7 : 1}
    />
  )

  const todayOrStreak =
    dateKey !== todayKey ? (
      <Pressable
        onPress={() => setDateKeyTransition(todayKey)}
        accessibilityRole="button"
        accessibilityLabel="Back to today"
        accessibilityHint="Shows the diary for today"
      >
        {({ pressed }) => (
          <Box
            className="flex-row items-center justify-center gap-1.5 px-2.5"
            style={{
              height: 52,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
              backgroundColor: voltOf(colors),
              transform: pressed ? [{ translateX: 3 }, { translateY: 3 }] : undefined,
            }}
          >
            <Feather name="corner-up-left" size={compact ? 14 : 16} color={onVoltOf(colors)} />
            <Text
              size="2xs"
              bold
              className="uppercase"
              style={{
                color: onVoltOf(colors),
                fontFamily: fonts.mono,
                letterSpacing: 0.06,
              }}
            >
              Today
            </Text>
          </Box>
        )}
      </Pressable>
    ) : (
      <StreakKey streak={streak} compact={compact} narrow={narrow} />
    )

  // On narrow phones the refresh key drops out of the bar: pull-to-refresh
  // covers it, and the date label keeps its full width instead of truncating.
  const refreshFromYazio = useCallback(() => {
    void load({ force: true })
  }, [load])
  const refreshButton =
    authenticated && !isDemo && !narrow ? (
      <DateBarKey
        colors={colors}
        icon="download-cloud"
        accessibilityLabel="Refresh from YAZIO"
        onPress={refreshFromYazio}
        iconSize={compact ? 16 : 18}
        disabled={showImportProgress}
        busy={showImportProgress}
        accessibilityState={{ busy: showImportProgress }}
      />
    ) : null

  const copyButton = (
    <DateBarKey
      colors={colors}
      icon="copy"
      accessibilityLabel="Copy from another date"
      onPress={() => setCopyPickerOpen(true)}
      iconSize={narrow ? 14 : compact ? 16 : 18}
    />
  )

  // Separated keys on every width: chevrons flank the date, the streak or
  // back-to-today key sits beside it, and refresh/copy close the row. Each
  // key carries its own border and plate, with an 8px gap between keys, so
  // nothing reads as one merged strip and shadows never merge.
  const dateChrome = (
    <Box className="mb-3 flex-row gap-2">
      <Plate>{prevDayButton}</Plate>
      <Plate style={{ flex: 1, minWidth: 0 }}>{dateButton}</Plate>
      <Plate>{nextDayButton}</Plate>
      <Plate>{todayOrStreak}</Plate>
      {refreshButton ? <Plate>{refreshButton}</Plate> : null}
      <Plate>{copyButton}</Plate>
    </Box>
  )

  // Short windows shrink the square on wide screens so the summary column
  // fits the visible height: the cap reserves roughly 834px for the banner,
  // docked bar, date chrome, macro bars, and hydration cards around it.
  // Below that the column scrolls internally with the date chrome pinned.
  const baseSquareSize = isXl ? 256 : isLarge ? 232 : isWide ? 208 : width < 380 ? 176 : 184
  const summarySquareSize = isWide
    ? Math.min(baseSquareSize, Math.max(windowHeight - 834, 132))
    : baseSquareSize

  // Summary header is a stat band: solid primary chip, label, then the
  // consumed/goal count. The 3px primary rule under it carries the band.
  const summaryCard = (
    <Plate style={{ marginBottom: 12, marginRight: 4 }}>
      <Card
        variant="elevated"
        className="overflow-hidden border p-0"
        style={{
          borderWidth: borders.width,
          borderColor: colors.border,
          borderRadius: radii.none,
        }}
      >
        <Box
          className={`flex-row items-center gap-2 ${narrow ? "px-3 py-2" : "px-3.5 py-2.5"}`}
          style={{
            backgroundColor: colors.primary,
            borderBottomWidth: 3,
            borderBottomColor: colors.border,
            minHeight: narrow ? 44 : 48,
          }}
        >
          <Box
            className="shrink-0 items-center justify-center rounded-none"
            style={{
              width: 28,
              height: 28,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
              backgroundColor: voltOf(colors),
            }}
          >
            <Feather name="zap" size={15} color={onVoltOf(colors)} />
          </Box>
          <Text
            size="xs"
            bold
            className="shrink-0 font-mono uppercase"
            style={{ color: colors.onPrimary, letterSpacing: 0.08 }}
          >
            Calories
          </Text>
          <Text
            size="sm"
            bold
            className="font-tabular min-w-0 flex-1 text-right"
            maxFontSizeMultiplier={2}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={{
              fontFamily: fonts.mono,
              fontSize: narrow ? 12 : undefined,
              letterSpacing: narrow ? 0.02 : 0.04,
              color: colors.onPrimary,
            }}
          >
            {formatThousands(Math.round(totals.kcal))} /{" "}
            {formatThousands(Math.round(settings.calorie_goal))} KCAL
          </Text>
        </Box>
        <Box className="items-center px-4 pb-0 pt-3">
          <CalorieRing
            consumed={totals.kcal}
            goal={settings.calorie_goal}
            protein={totals.protein}
            carbs={totals.carbs}
            fat={totals.fat}
            size={summarySquareSize}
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
              className="uppercase"
              style={{ letterSpacing: 0.06, color: colors.snack }}
            >
              {formatThousands(summary.steps)} steps
            </Text>
          </Box>
        ) : null}
      </Card>
    </Plate>
  )

  const waterAccent = colors.water ?? colors.primary
  const weightAccent = colors.weight ?? colors.primary

  const stackHydration = width < 360

  // Water and weight are stat cards (Physiquinator pattern): a tinted value
  // band closed by a 3px accent rule, over a surfaceAlt label strip. The
  // water quick-add lives in the strip as a solid plate segment.
  const waterProgress = waterGoal > 0 ? Math.min(waterIntake / waterGoal, 1) : 0
  const hydrationRow = (
    <Box className={`mb-3 ${stackHydration ? "flex-col gap-3" : `flex-row gap-3`}`}>
      <Plate style={stackHydration ? { minWidth: 0 } : { flex: 1, minWidth: 0 }}>
        <Box
          className="min-w-0 overflow-hidden rounded-none border p-0"
          style={{
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: colors.surface,
          }}
        >
          <Pressable
            onPress={() => setLogWaterOpen(true)}
            className="min-w-0 gap-2 px-2.5 py-2.5 active:bg-background-100"
            style={{
              backgroundColor: `${waterAccent}26`,
              borderBottomWidth: 3,
              borderBottomColor: waterAccent,
              minHeight: 92,
              justifyContent: "center",
            }}
            accessibilityRole="button"
            accessibilityHint="Opens water logging"
          >
            <View className="min-w-0 flex-row items-center gap-2">
              <Box
                className="shrink-0 items-center justify-center rounded-none"
                style={{
                  width: 36,
                  height: 36,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                  backgroundColor: waterAccent,
                }}
              >
                <Feather name="droplet" size={17} color={colors.onPrimary} />
              </Box>
              <Box className="min-w-0 flex-1">
                <Text
                  size="md"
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
            </View>
            {waterGoal > 0 ? (
              <View
                accessible={true}
                accessibilityRole="progressbar"
                accessibilityLabel="Water progress"
                accessibilityValue={{
                  min: 0,
                  max: Math.round(waterGoal),
                  now: Math.round(Math.max(0, waterIntake)),
                }}
                className="overflow-hidden rounded-none border"
                style={{
                  height: 9,
                  borderWidth: borders.widthThin,
                  borderColor: waterAccent,
                  backgroundColor: `${waterAccent}1F`,
                  borderRadius: radii.none,
                }}
              >
                <View
                  style={{
                    width: `${waterProgress * 100}%`,
                    height: "100%",
                    backgroundColor: waterAccent,
                  }}
                />
              </View>
            ) : null}
          </Pressable>
          <View className="flex-row items-stretch" style={{ minHeight: 44 }}>
            <Pressable
              onPress={() => void handleQuickWater(250)}
              className="flex-1 cursor-pointer items-center justify-center px-2 active:bg-background-100"
              style={{
                minHeight: 44,
                backgroundColor: waterAccent,
                borderRadius: radii.none,
              }}
              accessibilityRole="button"
              accessibilityLabel={`Add ${formatWaterAmount(250, settings.units)} water`}
              accessibilityHint={`Quick adds ${formatWaterAmount(250, settings.units)} of water`}
            >
              <Text
                size="2xs"
                bold
                numberOfLines={1}
                className="font-mono uppercase leading-none"
                style={{ color: colors.onPrimary, letterSpacing: 0.04 }}
              >
                +{formatWaterAmount(250, settings.units)}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleQuickWater(500)}
              className="flex-1 cursor-pointer items-center justify-center px-2 active:bg-background-100"
              style={{
                minHeight: 44,
                backgroundColor: colors.surfaceAlt,
                borderRadius: radii.none,
                borderLeftWidth: borders.width,
                borderLeftColor: colors.border,
              }}
              accessibilityRole="button"
              accessibilityLabel={`Add ${formatWaterAmount(500, settings.units)} water`}
              accessibilityHint={`Quick adds ${formatWaterAmount(500, settings.units)} of water`}
            >
              <Text
                size="2xs"
                bold
                numberOfLines={1}
                className="font-mono uppercase leading-none"
                style={{ color: waterAccent, letterSpacing: 0.04 }}
              >
                +{formatWaterAmount(500, settings.units)}
              </Text>
            </Pressable>
          </View>
        </Box>
      </Plate>
      <Plate style={stackHydration ? { minWidth: 0 } : { flex: 1, minWidth: 0 }}>
        <Box
          className="min-w-0 overflow-hidden rounded-none border p-0"
          style={{
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: colors.surface,
          }}
        >
          <Pressable
            onPress={() => setLogWeightOpen(true)}
            className="min-w-0 cursor-pointer gap-2 px-2.5 py-2.5 active:bg-background-100"
            style={{
              backgroundColor: `${weightAccent}26`,
              borderBottomWidth: 3,
              borderBottomColor: weightAccent,
              minHeight: 92,
              justifyContent: "center",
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
                  width: 36,
                  height: 36,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                  backgroundColor: weightAccent,
                }}
              >
                <Feather name="activity" size={17} color={colors.onPrimary} />
              </Box>
              <Box className="min-w-0 flex-1">
                <Text
                  size="md"
                  bold
                  numberOfLines={1}
                  className="font-tabular"
                  style={{ color: weightAccent }}
                >
                  {displayedWeight != null ? formatWeight(displayedWeight, settings.units) : "-"}
                </Text>
                {displayedWeight == null ? (
                  <Text
                    size="2xs"
                    numberOfLines={1}
                    className="uppercase"
                    style={{ color: colors.textMuted, fontSize: 11, letterSpacing: 0.06 }}
                  >
                    Tap to log
                  </Text>
                ) : null}
              </Box>
            </View>
            {weightHistory.length >= 2 ? (
              <View className="flex-row items-end gap-1" style={{ height: 20 }}>
                {(() => {
                  const vals = weightHistory.slice(-7).map((w) => w.weight_kg)
                  const min = Math.min(...vals)
                  const max = Math.max(...vals)
                  const range = max - min || 1
                  return vals.map((v, i) => {
                    const h = 5 + ((v - min) / range) * 13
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
          <View
            className="flex-row items-center"
            style={{ minHeight: 44, backgroundColor: colors.surfaceAlt }}
          >
            <Text
              size="2xs"
              bold
              className="min-w-0 flex-1 px-2.5 font-mono uppercase"
              numberOfLines={1}
              style={{ color: colors.textMuted, letterSpacing: 0.1 }}
            >
              {weightHistory.length >= 2
                ? `Weight · ${weightHistory.length} entries`
                : weightHistory.length === 1
                  ? "Weight · 1 weigh-in"
                  : "Weight · tap to log"}
            </Text>
          </View>
        </Box>
      </Plate>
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
        {isWide ? (
          // Wide screens: two independent scroll areas in a flex row that
          // fills the container height. The left column pins the date
          // chrome and scrolls its summary cards; the right column scrolls
          // the meals. Heights come from layout, never viewport math, so
          // nothing clips below the fold at short window heights.
          <Box
            className={`w-full flex-1 flex-row ${isLarge ? "gap-6" : "gap-5"}`}
            style={{
              paddingLeft: isLarge ? 24 : 20,
              paddingRight: isLarge ? 24 : 20,
              paddingTop: spacing.xs + (isLarge ? 24 : 20),
            }}
          >
            <Box
              className={`${
                isXl ? "w-[480px]" : isLarge ? "w-[440px]" : "w-[400px]"
              } shrink-0 gap-4`}
              style={{ minHeight: 0 }}
            >
              {dateChrome}
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{
                  gap: 16,
                  paddingBottom: isLarge ? 24 : 20,
                  paddingRight: 4,
                }}
                showsVerticalScrollIndicator={false}
              >
                {summaryCard}
                {hydrationRow}
              </ScrollView>
            </Box>
            <Box className="min-w-0 flex-1" style={{ minHeight: 0 }}>
              <ScrollView
                refreshControl={
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    tintColor={colors.primary}
                  />
                }
                style={{ flex: 1 }}
                contentContainerStyle={{
                  paddingBottom: isLarge ? 24 : 20,
                  paddingRight: 4,
                }}
                showsVerticalScrollIndicator={false}
              >
                {entries.length === 0 && !isInitialLoading ? emptyDiaryCard("arrow-up") : null}
                <Box
                  className={isLarge ? "gap-4" : "gap-3.5"}
                  style={
                    Platform.OS === "web"
                      ? ({
                          display: "grid",
                          gridTemplateColumns: isLarge
                            ? "repeat(auto-fit, minmax(320px, 1fr))"
                            : "repeat(auto-fit, minmax(300px, 1fr))",
                          gap: isLarge ? 16 : 14,
                        } as never)
                      : undefined
                  }
                >
                  {renderMealSections("grid")}
                </Box>
              </ScrollView>
            </Box>
          </Box>
        ) : (
          <ScrollView
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
            contentContainerClassName={`w-full max-w-[720px] self-center p-3 ${
              width < layout.breakpointMedium ? "pb-24" : "pb-56"
            }`}
            style={{ paddingTop: spacing.xs }}
          >
            {dateChrome}
            {summaryCard}
            {hydrationRow}
            {!isWide ? (
              <Plate style={{ marginBottom: 12 }}>
                <Box
                  className="flex-row"
                  style={{
                    borderWidth: borders.width,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    borderRadius: radii.none,
                  }}
                >
                  {(
                    [
                      {
                        key: "search",
                        icon: "search" as const,
                        label: "Search",
                        a11y: "Log food by searching",
                        onPress: () => setLogSlotOpen(true),
                      },
                      {
                        key: "scan",
                        icon: "camera" as const,
                        label: "Scan",
                        a11y: "Scan a barcode",
                        onPress: () => router.push("/scan"),
                      },
                      {
                        key: "quick",
                        icon: "zap" as const,
                        label: "Quick kcal",
                        a11y: "Quick add calories",
                        onPress: () =>
                          router.push({
                            pathname: "/manual-entry",
                            params: { date: dateKey },
                          }),
                      },
                    ] as const
                  ).map((item, idx) => (
                    <Pressable
                      key={item.key}
                      onPress={item.onPress}
                      accessibilityRole="button"
                      accessibilityLabel={item.a11y}
                      className="flex-1 flex-row items-center justify-center gap-2 px-2 py-3 active:bg-background-100"
                      style={{
                        minHeight: 48,
                        borderLeftWidth: idx === 0 ? 0 : borders.width,
                        borderLeftColor: colors.border,
                      }}
                    >
                      <Feather name={item.icon} size={16} color={colors.primary} />
                      <Text
                        size="xs"
                        bold
                        className="font-mono uppercase"
                        style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.04 }}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </Box>
              </Plate>
            ) : null}
            {entries.length === 0 && !isInitialLoading ? emptyDiaryCard("arrow-down") : null}
            {/* Medium band (600-899): two meal columns fit, so sections
                share rows instead of stacking full width. */}
            {width >= layout.breakpointMedium ? (
              <Box className="w-full flex-row flex-wrap gap-2">{renderMealSections("wrap")}</Box>
            ) : (
              renderMealSections()
            )}
          </ScrollView>
        )}
      </PageContainer>

      {/* Wide screens put Log food and Shortcuts in the rail (see
          app/(tabs)/_layout.tsx), so no action sits over or below the
          diary here. Phones keep the absolute FAB cluster. */}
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
          <Plate style={{ width: "100%", maxWidth: 420 }}>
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
              <Box className="flex-row items-center gap-3">
                <IconWell icon="command" accent={colors.primary} size={36} plated />
                <Text
                  size="sm"
                  style={{ fontFamily: fonts.mono, fontWeight: "700", letterSpacing: 0.4, flex: 1 }}
                >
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
          </Plate>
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

      {/* Logging actions live in the in-flow Log pad above meals on phones
          (no floating FAB covering the Weight card) and in the rail on wide
          screens. */}
    </Box>
  )
}
