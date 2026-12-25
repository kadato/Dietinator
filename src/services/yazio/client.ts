import { Yazio } from "yazio"
import { getSettings } from "@/db/settings"
import {
  clearAuth,
  getActiveAccountId,
  getCredentials,
  getToken,
  saveCredentials,
  saveToken,
  setActiveAccountId,
  type StoredToken,
} from "./auth-storage"
import { resolveFoodDatabaseCountry } from "@/utils/food-database-country"
import { withRetry } from "@/utils/retry"
import { installYazioWebFetch } from "./web-fetch"

installYazioWebFetch()

let client: Yazio | null = null
let initPromise: Promise<Yazio | null> | null = null

type YazioProfileSlice = {
  unit_energy: string
  food_database_country: string
  sex: "male" | "female" | "other"
}

let cachedProfile: YazioProfileSlice | null = null
let cachedProfileAt = 0
let profilePromise: Promise<YazioProfileSlice | null> | null = null
let profileCacheEpoch = 0
const PROFILE_TTL_MS = 10 * 60_000

/** Return the singleton client, initializing it from stored tokens/credentials if needed. */
export async function ensureYazioClient(): Promise<Yazio | null> {
  if (client) return client
  if (!initPromise) {
    initPromise = initYazioClient().finally(() => {
      initPromise = null
    })
  }
  return initPromise
}

/** Cached YAZIO profile fields for search and nutrient units. One load runs at a time. */
export async function getYazioProfile(): Promise<YazioProfileSlice | null> {
  if (cachedProfile && Date.now() - cachedProfileAt < PROFILE_TTL_MS) return cachedProfile
  if (profilePromise) return profilePromise
  const epoch = profileCacheEpoch
  const request = (async () => {
    const yazio = await ensureYazioClient()
    if (!yazio) return null
    try {
      const profile = await withRetry(() => yazio.user.get())
      if (epoch !== profileCacheEpoch) return cachedProfile
      cachedProfile = {
        unit_energy: profile.unit_energy ?? "kcal",
        food_database_country: profile.food_database_country || profile.country || "DE",
        sex: profile.sex ?? "male",
      }
      cachedProfileAt = Date.now()
    } catch {
      return cachedProfile
    }
    return cachedProfile
  })()
  profilePromise = request
  void request.then(
    () => {
      if (profilePromise === request) profilePromise = null
    },
    () => {
      if (profilePromise === request) profilePromise = null
    },
  )
  return request
}

/** Fire-and-forget warm-up so the first food search skips the profile round-trip. */
export function warmYazioProfile(): void {
  void getYazioProfile().catch(() => undefined)
}

/** YAZIO profile `unit_energy` (kcal or kj); cached per session. */
export async function getYazioEnergyUnit(): Promise<string> {
  const profile = await getYazioProfile()
  return profile?.unit_energy ?? "kcal"
}

/** Product search options aligned with the user's YAZIO food database country. */
export async function getYazioProductSearchOptions(): Promise<{
  countries: string[]
  sex: "male" | "female"
}> {
  const [settings, profile] = await Promise.all([getSettings(), getYazioProfile()])
  const country = resolveFoodDatabaseCountry(
    settings.food_database_country,
    profile?.food_database_country,
  )
  const sex = profile?.sex === "female" ? "female" : "male"
  return {
    countries: [country.toUpperCase()],
    sex,
  }
}

export function clearYazioProfileCache(): void {
  profileCacheEpoch += 1
  cachedProfile = null
  cachedProfileAt = 0
  profilePromise = null
}

/**
 * The yazio client only caches a token after a call that started from the
 * stored token. When the stored token has expired, every concurrent
 * `authenticate()` starts its own password grant, and the losing request fails
 * the whole import. Share one in-flight authenticate promise per client so the
 * profile warm-up and the first diary or food request cannot race each other.
 */
function shareAuthRefresh(yazio: Yazio): Yazio {
  const auth = (yazio as unknown as { auth?: { authenticate?: () => Promise<unknown> } }).auth
  if (!auth || typeof auth.authenticate !== "function") return yazio
  const authenticate = auth.authenticate.bind(auth)
  let inFlight: Promise<unknown> | null = null
  auth.authenticate = () => {
    if (!inFlight) {
      inFlight = authenticate().finally(() => {
        inFlight = null
      })
    }
    return inFlight
  }
  return yazio
}

export async function initYazioClient(): Promise<Yazio | null> {
  const [token, credentials] = await Promise.all([getToken(), getCredentials()])
  if (!token && !credentials) {
    client = null
    return null
  }

  const onRefresh = async ({ token: refreshed }: { token: StoredToken }) => {
    await saveToken(refreshed)
  }

  // Pass BOTH when available: an expired cached token cannot be refreshed
  // without credentials (the yazio client re-auths from `credentials`).
  if (token && credentials) {
    client = shareAuthRefresh(new Yazio({ token, credentials, onRefresh }))
  } else if (token) {
    client = shareAuthRefresh(new Yazio({ token, onRefresh }))
  } else if (credentials) {
    client = shareAuthRefresh(new Yazio({ credentials, onRefresh }))
  }

  return client
}

export async function loginWithCredentials(username: string, password: string): Promise<Yazio> {
  const yazio = new Yazio({
    credentials: { username, password },
    onRefresh: async ({ token }: { token: StoredToken }) => {
      await saveToken(token)
    },
  })

  // Validate credentials BEFORE persisting them, because a failed login must not
  // leave stale credentials behind that poison every later session. The
  // oauth/token handshake is a flaky unofficial endpoint: transient network
  // failures (for examplea dev-server proxy 502) are retried, hard auth errors
  // (401 wrong password) are not.
  await withRetry(() => yazio.user.get())
  clearYazioProfileCache()
  const stored = await getToken()
  if (!stored) {
    throw new Error("Authentication succeeded but no token was stored.")
  }
  // Per-user isolation: a different YAZIO account (or demo -> YAZIO) must not
  // inherit the previous account's diary, weight, water, meals or streaks.
  const { ensureAccountDataIsolation } = await import("@/services/account")
  await ensureAccountDataIsolation(username)
  await saveCredentials({ username, password })
  const wrapped = shareAuthRefresh(yazio)
  client = wrapped
  return wrapped
}

export async function logoutYazio(): Promise<void> {
  client = null
  initPromise = null
  clearYazioProfileCache()
  const activeAccountId = await getActiveAccountId()
  await clearAuth()
  // Keep the SQLite owner id so the next login can back up this account's
  // settings or keep its data when the same account signs back in.
  if (activeAccountId) await setActiveAccountId(activeAccountId)
  const { clearImportCache } = await import("./sync")
  clearImportCache()
}
