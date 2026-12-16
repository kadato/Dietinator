import {
  ensureAccountDataIsolation,
  healLeakedDemoDataIfNeeded,
  initializeActiveAccountFromAuth,
} from "../account"
import { getDatabase } from "@/db/database"
import { getActiveAccountId, setActiveAccountId } from "@/services/yazio/auth-storage"
import { getSecureItem, setSecureItem, deleteSecureItem } from "@/utils/secure-storage"

jest.mock("@/db/database", () => ({
  getDatabase: jest.fn(),
}))

jest.mock("@/services/yazio/auth-storage", () => ({
  getActiveAccountId: jest.fn(),
  normalizeAccountId: (id: string) => id.trim().toLowerCase(),
  setActiveAccountId: jest.fn().mockResolvedValue(undefined),
}))

jest.mock("@/db/user-data", () => ({
  clearAllUserData: jest.fn().mockResolvedValue(undefined),
  clearDemoData: jest.fn().mockResolvedValue(undefined),
  hasAnyUserData: jest.fn().mockResolvedValue(true),
  hasDemoData: jest.fn().mockResolvedValue(false),
}))

jest.mock("@/services/yazio/client", () => ({
  clearYazioProfileCache: jest.fn(),
}))

jest.mock("@/services/yazio/sync", () => ({
  clearImportCache: jest.fn(),
}))

jest.mock("@/utils/secure-storage", () => ({
  getSecureItem: jest.fn(),
  setSecureItem: jest.fn().mockResolvedValue(undefined),
  deleteSecureItem: jest.fn().mockResolvedValue(undefined),
}))

const mockGetDatabase = getDatabase as jest.Mock
const mockGetActiveAccountId = getActiveAccountId as jest.Mock
const mockSetActiveAccountId = setActiveAccountId as jest.Mock
const mockGetSecureItem = getSecureItem as jest.Mock
const mockSetSecureItem = setSecureItem as jest.Mock
const mockDeleteSecureItem = deleteSecureItem as jest.Mock

describe("account isolation", () => {
  const runAsync = jest.fn().mockResolvedValue(undefined)
  const getFirstAsync = jest.fn().mockResolvedValue(null)
  const db = { runAsync, getFirstAsync }

  beforeEach(() => {
    jest.clearAllMocks()
    mockGetDatabase.mockResolvedValue(db)
    mockGetActiveAccountId.mockResolvedValue("old@example.com")
  })

  it("restores saved settings in one dynamic UPDATE", async () => {
    mockGetSecureItem.mockImplementation(async (key: string) => {
      if (key === "account_settings_new@example.com") {
        return JSON.stringify({
          id: 1,
          calorie_goal: 1800,
          units: "imperial",
          unknown_future_column: "ignored",
        })
      }
      if (key === "account_api_key_new@example.com") return "sk-new"
      if (key === "ai_api_key") return "sk-old"
      return null
    })

    await ensureAccountDataIsolation("new@example.com")

    expect(runAsync).toHaveBeenCalledTimes(1)
    const [sql, ...params] = runAsync.mock.calls[0]
    expect(sql).toBe("UPDATE settings SET calorie_goal = ?, units = ? WHERE id = 1")
    expect(params).toEqual([1800, "imperial"])
    expect(mockDeleteSecureItem).toHaveBeenCalledWith("ai_api_key")
    expect(mockSetSecureItem).toHaveBeenCalledWith("ai_api_key", "sk-new")
    expect(mockSetActiveAccountId).toHaveBeenCalledWith("new@example.com")
  })

  it("skips the settings UPDATE when the backup has no known columns", async () => {
    mockGetSecureItem.mockImplementation(async (key: string) => {
      if (key === "account_settings_new@example.com") {
        return JSON.stringify({ id: 1, unknown_future_column: "ignored" })
      }
      return null
    })

    await ensureAccountDataIsolation("new@example.com")

    expect(runAsync).not.toHaveBeenCalled()
    expect(mockDeleteSecureItem).toHaveBeenCalledWith("ai_api_key")
    expect(mockSetActiveAccountId).toHaveBeenCalledWith("new@example.com")
  })
})

describe("boot account helpers", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("initializes from pre-resolved auth without reading SecureStore again", async () => {
    const getCredentials = jest.fn()
    const isLoggedIn = jest.fn()

    await expect(
      initializeActiveAccountFromAuth(getCredentials, isLoggedIn, {
        activeAccountId: "user@example.com",
        loggedIn: true,
      }),
    ).resolves.toBe("user@example.com")

    expect(mockGetActiveAccountId).not.toHaveBeenCalled()
    expect(isLoggedIn).not.toHaveBeenCalled()
    expect(getCredentials).not.toHaveBeenCalled()
  })

  it("heals using a pre-resolved account id without re-reading it", async () => {
    await healLeakedDemoDataIfNeeded("demo")
    expect(mockGetActiveAccountId).not.toHaveBeenCalled()

    await healLeakedDemoDataIfNeeded("user@example.com")
    expect(mockGetActiveAccountId).not.toHaveBeenCalled()
  })
})
