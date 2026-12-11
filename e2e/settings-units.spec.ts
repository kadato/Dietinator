import { expect, test, bootAuthenticated, openSettingsSection } from "./helpers"

test.describe("settings forms (offline)", () => {
  test("imperial units switch the goal fields to in, lb and fl oz", async ({ page }) => {
    await bootAuthenticated(page)

    await openSettingsSection(page, "Device and preferences settings")
    await page.getByRole("button", { name: "Imperial" }).click()

    await openSettingsSection(page, "Goals and nutrition settings")
    await expect(page.getByRole("textbox", { name: "Water in fl oz" })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Height in in" })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Weight in lb" })).toBeVisible()

    // Switch back to metric so the control round-trips.
    await openSettingsSection(page, "Device and preferences settings")
    await page.getByRole("button", { name: "Metric" }).click()
  })

  test("a Settings tab press does not discard typed goal edits", async ({ page }) => {
    await bootAuthenticated(page)

    await openSettingsSection(page, "Goals and nutrition settings")
    const calories = page.getByRole("textbox", { name: "Calories in kcal" })
    await calories.fill("2100")

    let dialogMessage = ""
    page.once("dialog", (dialog) => {
      dialogMessage = dialog.message()
      void dialog.dismiss()
    })
    await page.getByRole("tab", { name: /Settings/ }).click()

    expect(dialogMessage).toContain("unsaved edits")
    await expect(calories).toHaveValue("2100")
  })
})
