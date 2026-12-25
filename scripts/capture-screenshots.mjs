import { chromium } from "@playwright/test"
import { spawn } from "node:child_process"
import { existsSync, mkdirSync } from "node:fs"
import { networkInterfaces } from "node:os"
import { join } from "node:path"

// 8089 is inside the Hyper-V excluded range (8081-8180) on Windows dev
// machines (same issue documented for the 9082 dev port), which makes
// serve-dist.mjs fail with EACCES. Default is 9089. Set SCREENSHOTS_PORT
// to override, for example when mirrored WSL networking holds 9089.
const PORT = Number(process.env.SCREENSHOTS_PORT) || 9089
const BASE_URL = `http://localhost:${PORT}`
// Probe [::1] when loopback IPv6 is available to avoid WSL2 mirrored-networking
// SYN drops (~150s stall) on closed 127.0.0.1 ports.
const HAS_LOOPBACK_IPV6 = Boolean(networkInterfaces().lo?.some((iface) => iface.address === "::1"))
const PROBE_URL = HAS_LOOPBACK_IPV6 ? `http://[::1]:${PORT}` : BASE_URL
const OUT_DIR = join(process.cwd(), "docs", "screenshots")

if (!existsSync(OUT_DIR)) {
  mkdirSync(OUT_DIR, { recursive: true })
}

// Start serve-dist server
const server = spawn("node", ["scripts/serve-dist.mjs"], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: "inherit",
})

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(PROBE_URL, { signal: AbortSignal.timeout(1000) })
      if (res.ok) return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
  }
  throw new Error("Server failed to start")
}

async function dismissModal(page, marker) {
  const back = page.getByRole("button", { name: "Go back" }).first()
  const cancel = page.getByRole("button", { name: "Cancel" }).first()
  if (await back.isVisible()) {
    await back.click()
  } else if (await cancel.isVisible()) {
    await cancel.click()
  } else {
    await page.keyboard.press("Escape")
  }
  await marker.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {})
}

async function waitForPaint(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const finish = () => requestAnimationFrame(() => requestAnimationFrame(resolve))
        if (document.fonts?.ready) {
          document.fonts.ready.then(finish, finish)
        } else {
          finish()
        }
      }),
  )
}

async function captureScheme(browser, scheme) {
  console.log(`\n=== Capturing ${scheme.toUpperCase()} screenshots ===\n`)

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: scheme,
  })

  try {
    const page = await context.newPage()

    // 1. DASHBOARD (DEMO SESSION)
    console.log(`Capturing dashboard-${scheme}...`)
    await page.goto(`${BASE_URL}/?demo=1`)
    await page
      .getByRole("button", { name: /calendar/i })
      .first()
      .waitFor({ timeout: 30000 })
    // The calendar button can match during the demo splash. The seeded
    // 35-day streak only exists once the diary itself has mounted.
    await page.getByText("35", { exact: true }).first().waitFor({ timeout: 30000 })
    await waitForPaint(page)
    await page.screenshot({ path: join(OUT_DIR, `dashboard-${scheme}.png`) })

    // 2. STATS & TRENDS
    console.log(`Capturing stats-${scheme}...`)
    await page.getByRole("tab", { name: /Stats/i }).click()
    await page.getByText("Consistency", { exact: false }).waitFor({ timeout: 15000 })
    await page.getByText("Body weight", { exact: false }).waitFor({ timeout: 15000 })
    await waitForPaint(page)
    await page.screenshot({ path: join(OUT_DIR, `stats-${scheme}.png`) })

    // 3. AI CHAT
    console.log(`Capturing ai-chat-${scheme}...`)
    await page.getByRole("tab", { name: /AI/i }).click()
    await page.getByText("Dietinator AI", { exact: false }).waitFor({ timeout: 15000 })
    await waitForPaint(page)
    await page.screenshot({ path: join(OUT_DIR, `ai-chat-${scheme}.png`) })

    // 4. FOOD SEARCH & FAVORITES
    console.log(`Capturing search-${scheme}...`)
    await page.goto(`${BASE_URL}/log-meal?meal=dinner`)
    await page
      .getByRole("button", { name: /Search foods/i })
      .first()
      .waitFor({ timeout: 15000 })
    await page
      .getByRole("button", { name: /Search foods/i })
      .first()
      .click()
    await page.getByPlaceholder(/Search/i).waitFor({ timeout: 15000 })
    await waitForPaint(page)
    await page.screenshot({ path: join(OUT_DIR, `search-${scheme}.png`) })

    // 5. ADD FOOD MODAL
    console.log(`Capturing add-food-${scheme}...`)
    const bananaItem = page.getByText("Banana").first()
    const oatmealItem = page.getByText("Oatmeal, cooked").first()
    if (await bananaItem.isVisible()) {
      await bananaItem.click()
    } else if (await oatmealItem.isVisible()) {
      await oatmealItem.click()
    } else {
      await page.locator('[aria-label*="calories"]').first().click()
    }
    const logButton = page.getByRole("button", { name: /Log .*to diary/ })
    await logButton.waitFor({ timeout: 15000 })
    await waitForPaint(page)
    await page.screenshot({ path: join(OUT_DIR, `add-food-${scheme}.png`) })

    // Dismiss modal
    await dismissModal(page, logButton)

    // 6. MEAL BUILDER MODAL
    console.log(`Capturing meal-builder-${scheme}...`)
    await page.goto(`${BASE_URL}/meal-builder`)
    const mealName = page.getByLabel("Meal name")
    await mealName.waitFor({ timeout: 15000 })
    await mealName.fill("Morning Power Bowl")
    await page.evaluate(() => document.activeElement?.blur?.())
    // Add items from favorites/recents if available
    const addOats = page.locator('[role="button"][aria-label*="Oatmeal"]').first()
    if (await addOats.isVisible()) {
      await addOats.click()
    }
    const addBanana = page.locator('[role="button"][aria-label*="Banana"]').first()
    if (await addBanana.isVisible()) {
      await addBanana.click()
    }
    // Scroll to top
    await page.evaluate(() => {
      const scrollable = document.querySelector('div[class*="r-150rngu"]')
      if (scrollable) scrollable.scrollTop = 0
      window.scrollTo(0, 0)
    })
    await waitForPaint(page)
    await page.screenshot({ path: join(OUT_DIR, `meal-builder-${scheme}.png`) })

    // Dismiss
    await dismissModal(page, mealName)

    // 7. LOG MEAL SCREEN
    console.log(`Capturing log-meal-${scheme}...`)
    await page.goto(`${BASE_URL}/log-meal?meal=lunch`)
    await page.getByText("Logged in Lunch", { exact: false }).waitFor({ timeout: 15000 })
    await waitForPaint(page)
    await page.screenshot({ path: join(OUT_DIR, `log-meal-${scheme}.png`) })

    // 8. SETTINGS SCREEN (Goals & Nutrition drilldown)
    console.log(`Capturing settings-${scheme}...`)
    await page.goto(`${BASE_URL}/(tabs)/settings`)
    const goalsSection = page.getByRole("button", { name: /Goals/i }).first()
    await goalsSection.waitFor({ timeout: 15000 })
    await goalsSection.click()
    await page.getByRole("button", { name: "Back to all settings" }).waitFor({ timeout: 15000 })
    await waitForPaint(page)
    await page.screenshot({ path: join(OUT_DIR, `settings-${scheme}.png`) })
  } finally {
    await context.close()
  }
}

async function captureAll() {
  try {
    await waitForServer()
    console.log("Server ready on port", PORT)

    const browser = await chromium.launch({ headless: true })
    try {
      await Promise.all([captureScheme(browser, "light"), captureScheme(browser, "dark")])
    } finally {
      await browser.close()
    }
    console.log("\nAll 16 screenshots generated successfully!\n")
  } finally {
    server.kill("SIGTERM")
  }
}

captureAll().catch((err) => {
  console.error("Screenshot capture failed:", err)
  server.kill("SIGTERM")
  process.exit(1)
})
