import React from "react"
import { render } from "@testing-library/react-native"
import { StreakKey, streakDisplay } from "@/components/StreakKey"
import { useTheme } from "@/hooks/useTheme"
import { lightColors } from "@/theme"

jest.mock("@/hooks/useTheme", () => ({ useTheme: jest.fn() }))

const mockUseTheme = useTheme as jest.MockedFunction<typeof useTheme>

describe("streakDisplay", () => {
  it("formats the count with a thousands separator and picks DAY only for 1", () => {
    expect(streakDisplay(0)).toMatchObject({ text: "0", unit: "DAYS" })
    expect(streakDisplay(1)).toMatchObject({ text: "1", unit: "DAY" })
    expect(streakDisplay(35)).toMatchObject({ text: "35", unit: "DAYS" })
    expect(streakDisplay(365)).toMatchObject({ text: "365", unit: "DAYS" })
    expect(streakDisplay(1234)).toMatchObject({ text: "1,234", unit: "DAYS" })
  })

  it("clamps negative and non-finite counts to 0", () => {
    expect(streakDisplay(-3).text).toBe("0")
    expect(streakDisplay(NaN).text).toBe("0")
  })

  it("shrinks the font as the text grows, never below 11, compact never larger", () => {
    const wide = [1, 35, 365, 1234, 12345].map((s) => streakDisplay(s).fontSize)
    for (let i = 1; i < wide.length; i++) {
      expect(wide[i]).toBeLessThanOrEqual(wide[i - 1])
    }
    expect(wide[wide.length - 1]).toBeGreaterThanOrEqual(11)
    for (const s of [1, 365, 12345]) {
      expect(streakDisplay(s, true).fontSize).toBeLessThanOrEqual(streakDisplay(s).fontSize)
    }
  })
})

describe("StreakKey", () => {
  beforeEach(() => {
    mockUseTheme.mockReturnValue({
      colors: lightColors,
      colorScheme: "light",
      isDark: false,
    } as never)
  })

  it("shows the count alone with the full phrase in the accessibility label", async () => {
    const screen = await render(<StreakKey streak={35} />)
    expect(screen.getByLabelText("35 days logging streak")).toBeTruthy()
    expect(screen.getByText("35")).toBeTruthy()
    expect(screen.queryByText("DAYS")).toBeNull()
  })

  it("still renders at 0 so the date bar never jumps", async () => {
    const screen = await render(<StreakKey streak={0} />)
    expect(screen.getByLabelText("0 days logging streak")).toBeTruthy()
    expect(screen.getByText("0")).toBeTruthy()
  })

  it("keeps the full label when narrow at four digits", async () => {
    const screen = await render(<StreakKey streak={1234} narrow />)
    expect(screen.getByLabelText("1,234 days logging streak")).toBeTruthy()
    expect(screen.getByText("1,234")).toBeTruthy()
  })
})
