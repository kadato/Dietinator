import {
  Stack,
  ThemeProvider as NavigationThemeProvider,
  useRouter,
  useSegments,
} from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { LogBox, Platform, StyleSheet, View } from "react-native"
import { StatusBar } from "expo-status-bar"
import * as SplashScreen from "expo-splash-screen"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { AppErrorBoundary } from "@/components/AppErrorBoundary"
import { AppProvider, useApp } from "@/context/AppContext"
import { NetworkProvider } from "@/context/NetworkContext"
import { ToastProvider } from "@/context/ToastContext"
import { UpdateProvider } from "@/context/UpdateContext"
import { ThemeProvider } from "@/context/ThemeContext"
import { useTheme } from "@/hooks/useTheme"
import { useBundledTerminalFont } from "@/utils/web-fonts"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { SafeAreaProvider } from "react-native-safe-area-context"
import { hideWebShell, registerWebServiceWorker } from "@/utils/web-shell"
import { initWebInstall } from "@/utils/web-install"
import { fonts, type ColorPalette } from "@/theme"
import { GluestackUIProvider } from "@ui/gluestack-ui-provider"
import { applyFontPatch } from "@/utils/font-patch"
import "../global.css"

applyFontPatch()

void SplashScreen.preventAutoHideAsync().catch(() => undefined)

let splashHidden = false
function hideSplashOnce() {
  if (splashHidden) return
  splashHidden = true
  void SplashScreen.hideAsync().catch(() => undefined)
}

// The web shell overlay sits above the app until RootNavigator paints. Hide it
// when an early render crash reaches the boundary so the recovery screen shows.
class WebShellErrorBoundary extends AppErrorBoundary {
  componentDidCatch() {
    hideWebShell()
  }
}

// Module-level silencing: must run before first render so the initial
// mount does not flash warnings. The deprecation is intentional (style
// pointerEvents is dropped by css-interop on web, verified live). RN's
// LogBox only silences its own logger; React DOM warnings go to
// console.error directly, so patch that on web as well.
LogBox.ignoreLogs([
  "props.pointerEvents is deprecated",
  "React does not recognize the `accessibilityRole`",
  '"barcode-scan" is not a valid icon name',
  "Reduced motion setting is enabled",
])
if (Platform.OS === "web" && typeof window !== "undefined") {
  const origError = console.error
  const origWarn = console.warn
  const shouldSuppress = (args: unknown[]) => {
    const text = args.map((a) => String(a)).join(" ")
    return (
      text.includes("props.pointerEvents is deprecated") ||
      text.includes("React does not recognize the `accessibilityRole`") ||
      text.includes("is not a valid icon name") ||
      text.includes("Reduced motion setting is enabled") ||
      text.includes("wasm streaming compile failed") ||
      text.includes("falling back to ArrayBuffer") ||
      text.includes("Incorrect response MIME type")
    )
  }

  console.error = (...args: unknown[]) => {
    if (shouldSuppress(args)) return
    origError(...(args as Parameters<typeof console.error>))
  }

  console.warn = (...args: unknown[]) => {
    if (shouldSuppress(args)) return
    origWarn(...(args as Parameters<typeof console.warn>))
  }
}

function RootNavigator() {
  const { ready, authenticated } = useApp()
  const { colors, isDark } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const segments = useSegments()
  const router = useRouter()
  const fontsLoaded = useBundledTerminalFont()
  // Web relies on font-display: swap and never blocks initial render on fonts.
  const fontsReady = Platform.OS === "web" || fontsLoaded

  const [forceShow, setForceShow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setForceShow(true), 5500)
    return () => clearTimeout(t)
  }, [])

  const readyToShow = ready || forceShow
  const canRenderApp = readyToShow && (fontsReady || forceShow)

  // React Navigation paints the screen container with its own theme. Without
  // this, the light DefaultTheme (background #f2f2f2) flashes behind the app
  // in dark mode during transitions/overscroll. Match it to the app palette.
  const navTheme = useMemo(
    () => ({
      dark: isDark,
      colors: {
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        notification: colors.primary,
      },
      fonts: {
        regular: {
          fontFamily: fonts.mono,
          fontWeight: "400" as const,
        },
        medium: {
          fontFamily: fonts.mono,
          fontWeight: "500" as const,
        },
        bold: {
          fontFamily: fonts.mono,
          fontWeight: "700" as const,
        },
        heavy: {
          fontFamily: fonts.mono,
          fontWeight: "800" as const,
        },
      },
    }),
    [colors, isDark],
  )

  useEffect(() => {
    if (!ready) return
    const inAuth = segments[0] === "login"
    const inPrivacy = segments[0] === "privacy"

    if (!authenticated && !inAuth && !inPrivacy) {
      const demoSuffix =
        typeof window !== "undefined" &&
        typeof window.location !== "undefined" &&
        window.location.search &&
        new URLSearchParams(window.location.search).get("demo") === "1"
          ? "?demo=1"
          : ""
      ;(router.replace as unknown as (path: string) => void)(`/login${demoSuffix}`)
    } else if (authenticated && inAuth) {
      router.replace("/(tabs)")
    }
  }, [ready, authenticated, segments, router])

  useEffect(() => {
    if (readyToShow) {
      hideWebShell()
    }
  }, [readyToShow])

  useEffect(() => {
    if (canRenderApp) {
      hideSplashOnce()
      return
    }
    if (ready && !fontsReady) {
      // On native, never keep the OS splash frozen past 1.2s waiting for fonts.
      const t = setTimeout(hideSplashOnce, 1200)
      return () => clearTimeout(t)
    }
  }, [canRenderApp, ready, fontsReady])

  if (!canRenderApp) {
    // On web, #app-shell covers the viewport until readyToShow flips true, so
    // rendering a JS spinner underneath would cause a shell-to-JS spinner flash.
    if (Platform.OS === "web") return null
    return (
      <View style={styles.loading}>
        <LoadingSpinner size={32} />
      </View>
    )
  }

  // Don't block render on auth or segments. Render the stack and let the
  // redirect effect handle it. Blocking here caused a dead lock when
  // segments was still [] on first frame and router.replace hadn't fired yet.
  // Keeping a spinner here forever looked like a frozen splash.

  const modalOptions = {
    presentation: "modal",
    // Modal screens are sheets and dismiss with a downward swipe on iOS.
    // The horizontal card direction below would otherwise leave sheets with
    // no working vertical gesture.
    gestureDirection: "vertical",
    fullScreenGestureEnabled: true,
  } as const

  return (
    <NavigationThemeProvider value={navTheme}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          gestureEnabled: true,
          // Card screens use edge-only swipe back. Full-screen swipe conflicts
          // with horizontal serving chips and the calorie ring.
          gestureDirection: "horizontal",
          fullScreenGestureEnabled: false,
        }}
      >
        <Stack.Screen name="login" />
        <Stack.Screen name="privacy" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="log-meal" options={modalOptions} />
        <Stack.Screen name="manual-entry" options={modalOptions} />
        <Stack.Screen name="meal-builder" options={modalOptions} />
        <Stack.Screen name="scan" options={modalOptions} />
        <Stack.Screen name="add-food" options={modalOptions} />
      </Stack>
    </NavigationThemeProvider>
  )
}

export default function RootLayout() {
  useEffect(() => {
    // Register the service worker for offline support and instant repeat loads.
    // RootNavigator calls hideWebShell() once `ready` becomes true.
    registerWebServiceWorker()
    // Capture `beforeinstallprompt` from app start, not only when the
    // Settings install row mounts. The event is single-use per firing.
    initWebInstall()
    const t = setTimeout(() => {
      hideSplashOnce()
      hideWebShell()
    }, 6000)
    return () => clearTimeout(t)
  }, [])

  // Presenting a modal marks the screen behind it aria-hidden. If the button
  // that opened the modal still holds focus, the browser blocks the attribute
  // ("Blocked aria-hidden on an element because its descendant retained
  // focus"). Blur the pressed button before the navigation commit so the
  // hidden screen never contains the focused element.
  useEffect(() => {
    if (Platform.OS !== "web") return
    const blurPressedButton = (event: Event) => {
      const target = event.target as HTMLElement | null
      if (!target || !target.closest?.('button, [role="button"], a')) return
      ;(document.activeElement as HTMLElement | null)?.blur?.()
    }
    document.addEventListener("click", blurPressedButton, true)
    return () => document.removeEventListener("click", blurPressedButton, true)
  }, [])

  return (
    <WebShellErrorBoundary>
      <AppProvider>
        <ThemeProvider>
          <ThemedApp />
        </ThemeProvider>
      </AppProvider>
    </WebShellErrorBoundary>
  )
}

/**
 * Everything that renders themed UI. Lives inside ThemeProvider so the
 * gluestack mode and the status bar follow the user's explicit theme choice.
 */
function ThemedApp() {
  const { colors, isDark } = useTheme()
  const gluestackMode = isDark ? "dark" : "light"

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
        <GluestackUIProvider mode={gluestackMode}>
          <NetworkProvider>
            <ToastProvider>
              <UpdateProvider>
                <RootNavigator />
              </UpdateProvider>
            </ToastProvider>
          </NetworkProvider>
        </GluestackUIProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    loading: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
  })
