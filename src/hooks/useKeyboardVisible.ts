import { useCallback, useEffect, useState } from "react"
import { Keyboard, LayoutAnimation, Platform } from "react-native"
import type { LayoutChangeEvent } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useReduceMotion } from "@/hooks/useReduceMotion"

export interface KeyboardState {
  keyboardHeight: number
  isKeyboardVisible: boolean
}

/**
 * Hook to track software keyboard height and visibility across iOS, Android, and Web.
 * Smoothly animates on iOS and handles Android and Web visualViewport accurately.
 */
export function useKeyboardHeight(options?: { enabled?: boolean }): KeyboardState {
  const enabled = options?.enabled ?? true
  const reduceMotion = useReduceMotion()
  const [keyboardHeight, setKeyboardHeight] = useState(0)

  useEffect(() => {
    if (!enabled) return
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow"
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide"

    const onShow = (e: { endCoordinates?: { height?: number } }) => {
      if (Platform.OS === "ios" && !reduceMotion) {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
      }
      setKeyboardHeight(e.endCoordinates?.height ?? 0)
    }
    const onHide = () => {
      if (Platform.OS === "ios" && !reduceMotion) {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
      }
      setKeyboardHeight(0)
    }

    const showSub = Keyboard.addListener(showEvent, onShow)
    const hideSub = Keyboard.addListener(hideEvent, onHide)

    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [enabled, reduceMotion])

  useEffect(() => {
    if (
      !enabled ||
      Platform.OS !== "web" ||
      typeof window === "undefined" ||
      !window.visualViewport
    )
      return
    const vv = window.visualViewport
    const update = () => {
      const offset = Math.max(0, Math.round(window.innerHeight - vv.height))
      setKeyboardHeight(offset > 50 ? offset : 0)
    }
    vv.addEventListener("resize", update)
    vv.addEventListener("scroll", update)
    return () => {
      vv.removeEventListener("resize", update)
      vv.removeEventListener("scroll", update)
    }
  }, [enabled])

  return {
    keyboardHeight: enabled ? keyboardHeight : 0,
    isKeyboardVisible: enabled && keyboardHeight > 0,
  }
}

export interface KeyboardInset {
  /**
   * Distance from the bottom of the screen to the top of the software
   * keyboard, or 0 while the keyboard is hidden. Bottom-anchored controls add
   * this to their resting offset.
   */
  inset: number
  isKeyboardVisible: boolean
  /** Attach to the screen's full-height root view. Android only; ignored elsewhere. */
  onRootLayout: (event: LayoutChangeEvent) => void
}

/**
 * Keyboard overlap for bottom-anchored controls (floating search, portion
 * dock). Solves two Android quirks that `keyboardHeight` alone gets wrong:
 *
 * - The reported height leaves out the navigation bar the IME covers, so it
 *   is shorter than the actual keyboard-to-screen-edge distance.
 * - Whether the OS already shrank the window for the IME depends on the
 *   device release: older ones honor `adjustResize`, Android 15+ draws
 *   edge-to-edge and leaves the window at full height. Lifting by the full
 *   keyboard on a resized window doubles the offset, so the hook measures
 *   how much the root view actually shrank instead of trusting the platform.
 */
export function useKeyboardInset(): KeyboardInset {
  const { keyboardHeight, isKeyboardVisible } = useKeyboardHeight()
  const insets = useSafeAreaInsets()
  const [rootHeight, setRootHeight] = useState(0)
  // Largest height seen. Screens are portrait-locked, so the keyboard-free
  // height stays here even after the window shrinks, and the shrunk layout can
  // land before the keyboard event reaches JS.
  const [restingRootHeight, setRestingRootHeight] = useState(0)

  const onRootLayout = useCallback((event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height
    setRootHeight(height)
    setRestingRootHeight((previous) => (height > previous ? height : previous))
  }, [])

  if (!isKeyboardVisible) {
    return { inset: 0, isKeyboardVisible: false, onRootLayout }
  }

  const covered = Platform.OS === "android" ? keyboardHeight + insets.bottom : keyboardHeight
  const shrunk = Platform.OS === "android" ? Math.max(0, restingRootHeight - rootHeight) : 0

  return {
    inset: Math.max(0, covered - shrunk),
    isKeyboardVisible,
    onRootLayout,
  }
}
