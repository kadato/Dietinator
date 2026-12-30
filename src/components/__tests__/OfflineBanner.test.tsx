import React from "react"
import { render } from "@testing-library/react-native"
import { OfflineBanner } from "@/components/OfflineBanner"
import { useNetwork } from "@/context/NetworkContext"
import { useTheme } from "@/hooks/useTheme"

jest.mock("@/context/NetworkContext", () => ({
  useNetwork: jest.fn(),
}))

jest.mock("@/hooks/useTheme", () => ({
  useTheme: jest.fn(),
}))

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))

jest.mock("@ui/box", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native")
  return { Box: View }
})

jest.mock("@ui/text", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native")
  return { Text }
})

const mockUseNetwork = useNetwork as jest.MockedFunction<typeof useNetwork>
const mockUseTheme = useTheme as jest.MockedFunction<typeof useTheme>

describe("OfflineBanner", () => {
  beforeEach(() => {
    mockUseNetwork.mockReturnValue({ isOnline: true })
    mockUseTheme.mockReturnValue({
      colors: {
        text: "#ffffff",
        border: "#374151",
        warning: "#f59e0b",
        onWarning: "#1a1b26",
        onPrimary: "#1a1b26",
        surface: "#24283b",
        surfaceAlt: "#2d324a",
      } as any,
      colorScheme: "dark",
      isDark: true,
    })
  })

  it("stays hidden when not visible, even while the device is offline", async () => {
    mockUseNetwork.mockReturnValue({ isOnline: false })
    const screen = await render(<OfflineBanner visible={false} />)
    expect(screen.toJSON()).toBeNull()
  })

  it("explains a YAZIO failure while online", async () => {
    const screen = await render(<OfflineBanner visible />)
    expect(screen.getByText("YAZIO unreachable — local diary active")).toBeTruthy()
  })

  it("switches to the offline message when the device has no connection", async () => {
    mockUseNetwork.mockReturnValue({ isOnline: false })
    const screen = await render(<OfflineBanner visible />)
    expect(screen.getByText("Device offline — logging locally, sync later")).toBeTruthy()
  })
})
