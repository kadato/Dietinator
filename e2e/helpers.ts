import { test as base, expect, type Page } from "@playwright/test"

export type { Page } from "@playwright/test"

export const test = base
export { expect }

/**
 * The app gates every screen behind auth. For local-first tests we seed the
 * web secure-storage fallback flag so the app boots into the tabs without
 * touching the network. YAZIO stays unreachable → offline banner shows and
 * the diary works from SQLite/OPFS only, exactly the offline path.
 */
export const AUTH_FLAG_KEY = "calorie_tracker_yazio_logged_in"

export async function seedAuthenticated(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    localStorage.setItem(key, "1")
  }, AUTH_FLAG_KEY)
}

export async function bootAuthenticated(page: Page): Promise<void> {
  await seedAuthenticated(page)
  await page.goto("/")
  // The Today screen's calendar button is unique to the dashboard.
  await expect(page.getByRole("button", { name: "Open calendar" })).toBeVisible({
    timeout: 30_000,
  })
}

/**
 * Settings is a hub + drilldown, and tab screens stay mounted, so a drilldown
 * survives tab switches. Return to the hub (when a section is already open)
 * before opening another one. Section rows carry no aria-label (2.5.3
 * label-in-name), so their accessible name is the visible "Title + subtitle";
 * callers pass "Goals and nutrition settings" style labels and the " settings"
 * suffix is stripped here.
 */
export async function openSettingsSection(page: Page, label: string): Promise<void> {
  await page.getByRole("tab", { name: /Settings/ }).click()
  const back = page.getByRole("button", { name: "Back to all settings" })
  if ((await back.count()) > 0) {
    await back.click()
  }
  await page.getByRole("button", { name: label.replace(/ settings$/, "") }).click()
}

export async function openCreateOptions(page: Page, meal: string): Promise<void> {
  await page.getByRole("button", { name: `Add food to ${meal}` }).click()
  await expect(page.getByRole("button", { name: "More" })).toBeVisible()
  await page.getByRole("button", { name: "More" }).click()
  await expect(page.getByText("What would you like to log or create?")).toBeVisible()
}

export async function quickAddEntry(
  page: Page,
  meal: string,
  kcal: string | number,
): Promise<void> {
  await openCreateOptions(page, meal)
  await page.getByRole("button", { name: "Quick Add" }).click()
  const calories = page.getByRole("textbox", { name: "Calories" })
  await expect(calories).toBeVisible()
  await calories.fill(String(kcal))
  await page.getByRole("button", { name: "Log entry" }).click()
}

const YAZIO_EMAIL = process.env.YAZIO_EMAIL
const YAZIO_PASSWORD = process.env.YAZIO_PASSWORD

export function useRealYazioAccount(): void {
  test.skip(!YAZIO_EMAIL || !YAZIO_PASSWORD, "YAZIO_EMAIL/YAZIO_PASSWORD not set")
  test.beforeEach(async ({ page }) => {
    page.setDefaultTimeout(60_000)
  })
}

export async function loginWithYazio(page: Page): Promise<void> {
  if (!YAZIO_EMAIL || !YAZIO_PASSWORD) {
    throw new Error("YAZIO_EMAIL and YAZIO_PASSWORD are required")
  }
  await page.goto("/")
  await expect(page.getByText("Dietinator", { exact: true })).toBeVisible({ timeout: 30_000 })
  await page.getByPlaceholder("YAZIO email").fill(YAZIO_EMAIL)
  await page.getByPlaceholder("Password").fill(YAZIO_PASSWORD)
  await page.getByRole("button", { name: /Sign in/i }).click()
  // Login imports today's diary from YAZIO, so wait for the dashboard to settle.
  await expect(page.getByRole("button", { name: "Open calendar" })).toBeVisible({
    timeout: 60_000,
  })
  await expect(page.getByText(/YAZIO offline|Offline - sync later/i)).toBeHidden()
}
