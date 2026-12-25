import {
  getActiveAccountId,
  normalizeAccountId,
  setActiveAccountId,
} from "@/services/yazio/auth-storage"
import { clearAllUserData, clearDemoData, hasDemoData } from "@/db/user-data"
import { clearYazioProfileCache } from "@/services/yazio/client"
import { clearImportCache } from "@/services/yazio/sync"
import { getDatabase } from "@/db/database"
import { DEFAULT_SETTINGS, updateSettings } from "@/db/settings"
import { deleteSecureItem, getSecureItem, setSecureItem } from "@/utils/secure-storage"

const SETTINGS_BACKUP_PREFIX = "account_settings_"
const API_KEY_BACKUP_PREFIX = "account_api_key_"

function logAccountError(message: string, error: unknown): void {
  console.warn(`[account] ${message}`, error)
}

/** Encode account ids into SecureStore-safe keys (letters, digits, dot, dash, underscore). */
function encodeAccountKey(accountId: string): string {
  let encoded = ""
  for (const char of accountId) {
    if (/^[A-Za-z0-9.-]$/.test(char)) {
      encoded += char
    } else {
      const code = char.codePointAt(0)?.toString(16) ?? "0"
      encoded += `_${code}_`
    }
  }
  return encoded
}

function settingsBackupKey(accountId: string): string {
  return `${SETTINGS_BACKUP_PREFIX}${encodeAccountKey(accountId)}`
}

function apiKeyBackupKey(accountId: string): string {
  return `${API_KEY_BACKUP_PREFIX}${encodeAccountKey(accountId)}`
}

async function backupCurrentAccountData(accountId: string): Promise<void> {
  if (!accountId || accountId === "demo") return
  try {
    const db = await getDatabase()
    const row = await db.getFirstAsync<Record<string, unknown>>(
      "SELECT * FROM settings WHERE id = 1",
    )
    if (row) {
      await setSecureItem(settingsBackupKey(accountId), JSON.stringify(row))
    }
    const apiKey = await getSecureItem("ai_api_key")
    if (apiKey) {
      await setSecureItem(apiKeyBackupKey(accountId), apiKey)
    }
  } catch (error) {
    logAccountError("Could not back up account data.", error)
  }
}

async function restoreSettingsBackup(accountId: string): Promise<void> {
  try {
    const raw = await getSecureItem(settingsBackupKey(accountId))
    if (!raw) return
    const saved = JSON.parse(raw) as Record<string, unknown>
    const db = await getDatabase()
    // Restore only columns that exist in the current settings schema; keys from other versions are skipped.
    const columns = await db.getAllAsync<{ name: string }>("PRAGMA table_info(settings)")
    const known = new Set(columns.map((column) => column.name))
    const presentCols = Object.keys(saved).filter(
      (col) => col !== "id" && known.has(col) && saved[col] !== undefined,
    )
    if (presentCols.length > 0) {
      const assignments = presentCols.map((col) => `${col} = ?`).join(", ")
      const values = presentCols.map((col) => saved[col] as string | number)
      await db.runAsync(`UPDATE settings SET ${assignments} WHERE id = 1`, ...values)
    }
  } catch (error) {
    logAccountError("Could not restore account settings.", error)
  }
}

async function restoreApiKeyBackup(accountId: string): Promise<void> {
  try {
    const savedKey = await getSecureItem(apiKeyBackupKey(accountId))
    if (savedKey) {
      await setSecureItem("ai_api_key", savedKey)
    } else {
      await deleteSecureItem("ai_api_key")
    }
  } catch (error) {
    logAccountError("Could not restore account API key.", error)
  }
}

async function restoreAccountData(accountId: string): Promise<void> {
  if (!accountId || accountId === "demo") return
  await restoreSettingsBackup(accountId)
  await restoreApiKeyBackup(accountId)
}

/**
 * Ensure the SQLite store belongs to `newAccountId`.
 * If the active account differs, the previous user's diary, weight, water,
 * foods, meals, AI chats and every setting (goals, theme, AI provider/model,
 * api key) are isolated per account. Previous account's settings/api key are
 * backed up and the new account's are restored so switching back is lossless.
 * The first tracked login (no previous active id) also wipes any legacy
 * untracked data so demo data never leaks into a real YAZIO account.
 */
export async function ensureAccountDataIsolation(newAccountId: string): Promise<void> {
  const normalized = normalizeAccountId(newAccountId)
  const prev = await getActiveAccountId()
  let wiped = false
  if (prev) {
    if (prev !== normalized) {
      await backupCurrentAccountData(prev)
      wiped = true
    }
  } else {
    // No tracked owner yet. Clear legacy data and the global API key before
    // adopting this account, then restore any backup saved for it.
    wiped = true
  }
  if (wiped) {
    await clearAllUserData()
    await deleteSecureItem("ai_api_key")
    clearImportCache()
    clearYazioProfileCache()
    await restoreAccountData(normalized)
  }
  await setActiveAccountId(normalized)
}

/**
 * Boot-time init: stamp the active account from existing auth without wiping.
 * Callers that already read the active account and login flag can pass them to
 * avoid repeating SecureStore reads on the boot path. Returns the active id.
 */
export async function initializeActiveAccountFromAuth(
  getCredentials: () => Promise<{ username: string } | null>,
  isLoggedIn: () => Promise<boolean>,
  resolved?: { activeAccountId?: string | null; loggedIn?: boolean },
): Promise<string | null> {
  const existing =
    resolved && resolved.activeAccountId !== undefined
      ? resolved.activeAccountId
      : await getActiveAccountId()
  if (existing) return existing
  const loggedIn = resolved?.loggedIn ?? (await isLoggedIn())
  if (!loggedIn) return null
  const creds = await getCredentials()
  if (creds?.username?.trim()) {
    const id = normalizeAccountId(creds.username)
    await setActiveAccountId(id)
    return id
  }
  // Logged in without credentials is the demo account.
  await setActiveAccountId("demo")
  return "demo"
}

/** Heal installs that leaked demo data before per-user tracking existed. */
export async function healLeakedDemoDataIfNeeded(
  resolvedActiveAccountId?: string | null,
): Promise<void> {
  const active =
    resolvedActiveAccountId !== undefined ? resolvedActiveAccountId : await getActiveAccountId()
  if (!active || active === "demo") return
  try {
    if (await hasDemoData()) {
      await clearDemoData()
      // Demo polluted a subset of settings. Reset those to defaults so the real
      // account does not keep demo's goals, height or AI flag. Next YAZIO import
      // will restore the real goals.
      try {
        await updateSettings({
          calorie_goal: DEFAULT_SETTINGS.calorie_goal,
          protein_goal: DEFAULT_SETTINGS.protein_goal,
          carbs_goal: DEFAULT_SETTINGS.carbs_goal,
          fat_goal: DEFAULT_SETTINGS.fat_goal,
          water_goal_ml: DEFAULT_SETTINGS.water_goal_ml,
          height_cm: DEFAULT_SETTINGS.height_cm,
          target_weight_kg: DEFAULT_SETTINGS.target_weight_kg,
          units: DEFAULT_SETTINGS.units,
          yazio_sync_enabled: DEFAULT_SETTINGS.yazio_sync_enabled,
          ai_enabled: DEFAULT_SETTINGS.ai_enabled,
          ai_provider: DEFAULT_SETTINGS.ai_provider,
          ai_model: DEFAULT_SETTINGS.ai_model,
        })
        await deleteSecureItem("ai_api_key")
      } catch (error) {
        logAccountError("Could not reset demo-polluted settings.", error)
      }
      clearImportCache()
      clearYazioProfileCache()
    }
  } catch (error) {
    logAccountError("Could not heal leaked demo data.", error)
  }
}
