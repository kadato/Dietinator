import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { getDatabase } from "@/db/database"
import { getSettings, updateSettings } from "@/db/settings"
import type { AppSettings } from "@/types"
import { getActiveAccountId, getCredentials, isLoggedIn } from "@/services/yazio/auth-storage"
import { initYazioClient as setupClient, warmYazioProfile } from "@/services/yazio/client"
import { backfillFoodSearchText } from "@/db/food-cache"
import { healLeakedDemoDataIfNeeded, initializeActiveAccountFromAuth } from "@/services/account"
import { ensureFreshDemoSession } from "@/services/demo"
import { pushSnapshot } from "@/services/agent-bridge"

type AppCoreState = {
  ready: boolean
  dbHealthy: boolean
  bootError: string | null
  authenticated: boolean
  settings: AppSettings
  /** True when the signed-in session is the sample demo account. */
  isDemo: boolean
}

type AppActionsValue = {
  refreshAuth: () => Promise<void>
  refreshSettings: () => Promise<void>
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>
  setYazioAvailable: (value: boolean) => void
  retryBoot: () => Promise<void>
}

type AppContextValue = AppCoreState & AppActionsValue

const DEFAULT_SETTINGS: AppSettings = {
  calorie_goal: 2000,
  protein_goal: 150,
  carbs_goal: 200,
  fat_goal: 65,
  units: "metric",
  yazio_sync_enabled: 0,
  food_database_country: "",
  update_check_enabled: 1,
  ai_enabled: 0,
  ai_provider: "openai",
  ai_base_url: "",
  ai_model: "",
  ai_system_prompt: "",
  agent_bridge_rev: 0,
  theme_preference: "system",
  water_goal_ml: 2500,
  height_cm: 0,
  target_weight_kg: 0,
}

const AppCoreContext = createContext<AppCoreState | null>(null)
const AppActionsContext = createContext<AppActionsValue | null>(null)
const ThemePreferenceContext = createContext<AppSettings["theme_preference"]>("system")
const YazioAvailabilityContext = createContext<boolean>(true)

async function resolveAuthState(): Promise<{
  authenticated: boolean
  isDemo: boolean
  activeAccountId: string | null
}> {
  const [loggedIn, activeAccountId] = await Promise.all([
    isLoggedIn(),
    getActiveAccountId().catch(() => null),
  ])
  const demo = loggedIn && activeAccountId === "demo"
  if (loggedIn) {
    await setupClient()
    warmYazioProfile()
  }
  return { authenticated: loggedIn, isDemo: demo, activeAccountId }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [core, setCore] = useState<AppCoreState>({
    ready: false,
    dbHealthy: true,
    bootError: null,
    authenticated: false,
    settings: DEFAULT_SETTINGS,
    isDemo: false,
  })
  const [yazioAvailable, setYazioAvailable] = useState(true)

  const refreshSettings = useCallback(async () => {
    const next = await getSettings()
    setCore((prev) => ({ ...prev, settings: next }))
  }, [])

  const refreshAuth = useCallback(async () => {
    const auth = await resolveAuthState()
    setCore((prev) => ({ ...prev, authenticated: auth.authenticated, isDemo: auth.isDemo }))
  }, [])

  const boot = useCallback(async (markReady = true) => {
    let dbHealthy = true
    let bootError: string | null = null
    let settings = DEFAULT_SETTINGS
    let authenticated = false
    let isDemo = false
    let resolvedAuth: { activeAccountId: string | null; loggedIn: boolean } | undefined

    const appendError = (err: unknown, fallback?: string) => {
      if (bootError !== null) return
      if (err instanceof Error) bootError = err.message
      else if (fallback) bootError = fallback
    }

    try {
      await getDatabase()
    } catch (error) {
      dbHealthy = false
      appendError(error, "Database failed to open.")
    }

    const [settingsRes, authRes] = await Promise.allSettled([getSettings(), resolveAuthState()])
    if (settingsRes.status === "fulfilled") {
      settings = settingsRes.value
    } else {
      appendError(settingsRes.reason, "Boot step failed.")
    }
    if (authRes.status === "fulfilled") {
      authenticated = authRes.value.authenticated
      isDemo = authRes.value.isDemo
      resolvedAuth = {
        activeAccountId: authRes.value.activeAccountId,
        loggedIn: authRes.value.authenticated,
      }
    } else {
      appendError(authRes.reason, "Boot step failed.")
    }

    // Reuse the auth lookup from above instead of reading the same SecureStore
    // keys again in each boot step.
    let activeAccountId: string | null | undefined
    try {
      activeAccountId = await initializeActiveAccountFromAuth(
        getCredentials,
        isLoggedIn,
        resolvedAuth,
      )
    } catch (error) {
      appendError(error)
    }
    try {
      await healLeakedDemoDataIfNeeded(activeAccountId)
    } catch (error) {
      appendError(error)
    }
    try {
      const demoLookup =
        resolvedAuth && activeAccountId !== undefined
          ? { activeAccountId, loggedIn: resolvedAuth.loggedIn }
          : undefined
      if (await ensureFreshDemoSession(demoLookup)) {
        settings = await getSettings()
      }
    } catch (error) {
      appendError(error)
    }

    // Batch all boot state into a single commit before flipping ready = true.
    setCore({
      ready: markReady,
      dbHealthy,
      bootError,
      authenticated,
      settings,
      isDemo,
    })
  }, [])

  const retryBoot = useCallback(async () => {
    setCore((prev) => ({ ...prev, ready: false }))
    await boot(true)
  }, [boot])

  useEffect(() => {
    let cancelled = false
    let timeout: ReturnType<typeof setTimeout> | null = null
    ;(async () => {
      // Hard fallback: boot must finish even if SQLite or SecureStore hangs
      // after a storage clear. 3.5s is enough for a cold start but short
      // enough that a stuck splash never looks frozen. Health flags still
      // record which step failed so the UI can offer retry.
      timeout = setTimeout(() => {
        if (!cancelled) setCore((prev) => (prev.ready ? prev : { ...prev, ready: true }))
      }, 3500)
      try {
        await boot(true)
      } finally {
        if (timeout) clearTimeout(timeout)
        if (!cancelled) setCore((prev) => (prev.ready ? prev : { ...prev, ready: true }))
      }
      // Run post-boot background warm-ups after SQLite and auth are ready so
      // they never contend with first-paint queries.
      void backfillFoodSearchText().catch(() => undefined)
      // Publish the initial snapshot from the web-host agent bridge so the /mcp
      // endpoint answers from the first session.
      void pushSnapshot().catch(() => undefined)
    })()
    return () => {
      cancelled = true
      if (timeout) clearTimeout(timeout)
    }
  }, [boot])

  const updateSettingsFn = useCallback(
    async (partial: Partial<AppSettings>) => {
      await updateSettings(partial)
      await refreshSettings()
    },
    [refreshSettings],
  )

  const actions = useMemo<AppActionsValue>(
    () => ({
      refreshAuth,
      refreshSettings,
      updateSettings: updateSettingsFn,
      setYazioAvailable,
      retryBoot,
    }),
    [refreshAuth, refreshSettings, updateSettingsFn, retryBoot],
  )

  const themePreference = core.settings.theme_preference

  return (
    <AppActionsContext.Provider value={actions}>
      <ThemePreferenceContext.Provider value={themePreference}>
        <YazioAvailabilityContext.Provider value={yazioAvailable}>
          <AppCoreContext.Provider value={core}>{children}</AppCoreContext.Provider>
        </YazioAvailabilityContext.Provider>
      </ThemePreferenceContext.Provider>
    </AppActionsContext.Provider>
  )
}

export function useThemePreference(): AppSettings["theme_preference"] {
  return useContext(ThemePreferenceContext)
}

export function useYazioAvailability(): {
  yazioAvailable: boolean
  setYazioAvailable: (value: boolean) => void
} {
  const yazioAvailable = useContext(YazioAvailabilityContext)
  const actions = useContext(AppActionsContext)
  if (!actions) throw new Error("useYazioAvailability must be used within AppProvider")
  return useMemo(
    () => ({ yazioAvailable, setYazioAvailable: actions.setYazioAvailable }),
    [yazioAvailable, actions],
  )
}

export function useAppActions(): AppActionsValue {
  const actions = useContext(AppActionsContext)
  if (!actions) throw new Error("useAppActions must be used within AppProvider")
  return actions
}

export function useApp(): AppContextValue {
  const core = useContext(AppCoreContext)
  const actions = useContext(AppActionsContext)
  if (!core || !actions) throw new Error("useApp must be used within AppProvider")
  return useMemo(() => ({ ...core, ...actions }), [core, actions])
}
