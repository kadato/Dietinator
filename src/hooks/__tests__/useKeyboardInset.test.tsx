import type { ReactNode } from "react"
import { renderHook, act } from "@testing-library/react-native"
import { Keyboard, Platform } from "react-native"
import { SafeAreaProvider } from "react-native-safe-area-context"
import { useKeyboardInset } from "@/hooks/useKeyboardVisible"

const metrics = (bottom: number) => ({
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom },
})

function wrapperWith(bottom: number) {
  function Wrapper({ children }: { children: ReactNode }) {
    return <SafeAreaProvider initialMetrics={metrics(bottom)}>{children}</SafeAreaProvider>
  }
  return Wrapper
}

type KeyboardCallbacks = {
  show: ((event: { endCoordinates: { height: number } }) => void) | null
  hide: (() => void) | null
}

function spyOnKeyboard(): { callbacks: KeyboardCallbacks; restore: () => void } {
  const callbacks: KeyboardCallbacks = { show: null, hide: null }
  const spy = jest.spyOn(Keyboard, "addListener").mockImplementation((event: string, cb: any) => {
    if (event.toLowerCase().includes("show")) callbacks.show = cb
    else if (event.toLowerCase().includes("hide")) callbacks.hide = cb
    return { remove: jest.fn() } as any
  })
  return { callbacks, restore: () => spy.mockRestore() }
}

describe("useKeyboardInset", () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("reports no inset while the keyboard is hidden", async () => {
    const keyboard = spyOnKeyboard()
    const { result } = await renderHook(() => useKeyboardInset(), {
      wrapper: wrapperWith(24),
    })

    expect(result.current.inset).toBe(0)
    expect(result.current.isKeyboardVisible).toBe(false)
    keyboard.restore()
  })

  it("uses the reported keyboard height when the window does not shrink", async () => {
    const os = jest.replaceProperty(Platform, "OS", "android")
    const keyboard = spyOnKeyboard()
    const { result } = await renderHook(() => useKeyboardInset(), {
      wrapper: wrapperWith(24),
    })

    await act(async () => {
      result.current.onRootLayout({ nativeEvent: { layout: { height: 800 } } } as never)
    })

    await act(async () => {
      keyboard.callbacks.show!({ endCoordinates: { height: 320 } })
    })

    // Edge-to-edge Android: the window keeps its height, and the reported
    // keyboard height leaves out the navigation bar it covers.
    expect(result.current.inset).toBe(344)

    await act(async () => {
      keyboard.callbacks.hide!()
    })
    expect(result.current.inset).toBe(0)

    keyboard.restore()
    os.restore()
  })

  it("does not lift twice when Android already shrank the root view", async () => {
    const os = jest.replaceProperty(Platform, "OS", "android")
    const keyboard = spyOnKeyboard()
    const { result } = await renderHook(() => useKeyboardInset(), {
      wrapper: wrapperWith(0),
    })

    await act(async () => {
      result.current.onRootLayout({ nativeEvent: { layout: { height: 800 } } } as never)
    })

    // The shrunk layout can land before the keyboard event reaches JS, so the
    // hook keeps the tallest height it has seen.
    await act(async () => {
      result.current.onRootLayout({ nativeEvent: { layout: { height: 480 } } } as never)
    })
    await act(async () => {
      keyboard.callbacks.show!({ endCoordinates: { height: 320 } })
    })

    expect(result.current.inset).toBe(0)

    keyboard.restore()
    os.restore()
  })
})
