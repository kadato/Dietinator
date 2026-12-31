import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  AccessibilityInfo,
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native"
import type { TextStyle } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Feather } from "@expo/vector-icons"
import { Fab } from "@/components/Fab"
import { useTheme } from "@/hooks/useTheme"
import { useReduceMotion } from "@/hooks/useReduceMotion"
import { useKeyboardInset } from "@/hooks/useKeyboardVisible"
import { getErrorMessage } from "@/utils/error-message"
import { mixColors } from "@/utils/color"
import {
  spacing,
  fonts,
  layout,
  type ColorPalette,
  borders,
  radii,
  plateShadow,
  chipTint,
} from "@/theme"

export type ToastType = "success" | "error" | "info" | "warning"

export type ToastOptions = {
  type?: ToastType
  title?: string
  message: string
  duration?: number
}

type ToastState = ToastOptions & { id: number }

type UndoState = { id: number; message: string; onUndo: () => void }

type ToastContextValue = {
  showToast: (options: ToastOptions) => void
  showSuccess: (message: string, title?: string) => void
  showError: (error: unknown, fallback?: string, title?: string) => void
  showInfo: (message: string, title?: string) => void
  showWarning: (message: string, title?: string) => void
  showUndo: (message: string, onUndo: () => void) => void
  /** Undo FAB only, no toast banner. Use for quick-add where the toast covers the FAB. */
  showUndoFab: (message: string, onUndo: () => void) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const DEFAULT_DURATION: Record<ToastType, number> = {
  success: 2600,
  info: 2800,
  warning: 3200,
  error: 4000,
}

const UNDO_TTL_MS = 8000
const SWIPE_DISMISS_DX = 64
const NATIVE_DRIVER = Platform.OS !== "web"

function ToastHost({ toast, onDismiss }: { toast: ToastState | null; onDismiss: () => void }) {
  const insets = useSafeAreaInsets()
  const { inset: keyboardInset, isKeyboardVisible } = useKeyboardInset()
  const { colors } = useTheme()
  const reduceMotion = useReduceMotion()
  const styles = useMemo(() => createToastStyles(colors), [colors])
  const [opacity] = useState(() => new Animated.Value(0))
  const [translateY] = useState(() => new Animated.Value(-24))
  const [translateX] = useState(() => new Animated.Value(0))
  const [progress] = useState(() => new Animated.Value(1))
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [dismissing, setDismissing] = useState(false)
  const [prevToastId, setPrevToastId] = useState<number | null>(toast?.id ?? null)
  if ((toast?.id ?? null) !== prevToastId) {
    setPrevToastId(toast?.id ?? null)
    if (dismissing) setDismissing(false)
  }

  const dismiss = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (reduceMotion) {
      opacity.setValue(0)
      onDismiss()
      return
    }
    Animated.timing(opacity, {
      toValue: 0,
      duration: 140,
      useNativeDriver: NATIVE_DRIVER,
    }).start(({ finished }) => {
      if (finished) onDismiss()
    })
  }, [opacity, onDismiss, reduceMotion])

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderMove: (_, gesture) => translateX.setValue(gesture.dx),
        onPanResponderRelease: (_, gesture) => {
          if (Math.abs(gesture.dx) > SWIPE_DISMISS_DX) {
            setDismissing(true)
            Animated.timing(translateX, {
              toValue: gesture.dx > 0 ? 480 : -480,
              duration: 160,
              useNativeDriver: NATIVE_DRIVER,
            }).start(({ finished }) => {
              if (finished) onDismiss()
            })
          } else {
            Animated.spring(translateX, {
              toValue: 0,
              useNativeDriver: NATIVE_DRIVER,
              bounciness: 0,
            }).start()
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: NATIVE_DRIVER,
            bounciness: 0,
          }).start()
        },
      }),
    [onDismiss, translateX],
  )

  useEffect(() => {
    if (!toast || dismissing) return

    translateX.setValue(0)
    progress.setValue(1)
    if (reduceMotion) {
      opacity.setValue(1)
      translateY.setValue(0)
    } else {
      opacity.setValue(0)
      // Android hosts feedback at the bottom (Material convention), so it
      // rises into place. Other platforms drop from the top.
      translateY.setValue(Platform.OS === "android" ? 24 : -24)
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(translateY, { toValue: 0, duration: 200, useNativeDriver: NATIVE_DRIVER }),
      ]).start()
    }

    const type = toast.type ?? "info"
    const duration = toast.duration ?? DEFAULT_DURATION[type]
    Animated.timing(progress, {
      toValue: 0,
      duration,
      useNativeDriver: NATIVE_DRIVER,
    }).start()
    timerRef.current = setTimeout(dismiss, duration)

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [toast, dismissing, opacity, translateX, translateY, progress, dismiss, reduceMotion])

  if (!toast) return null

  const type = toast.type ?? "info"
  const palette = toastPalette(type, colors)
  const icon = toastIcon(type)
  const bottomOffset = Math.max(insets.bottom, keyboardInset)
  // Clear the bottom tab bar (56dp + 12dp dock padding + 4dp top) or floating
  // LogDock when the keyboard is hidden on Android so toasts never cover navigation.
  const androidChromeOffset = isKeyboardVisible ? spacing.md : layout.tabBarHeight + spacing.lg + 8

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.host,
        Platform.OS === "android"
          ? { bottom: 0, paddingBottom: bottomOffset + androidChromeOffset }
          : { paddingTop: Platform.OS !== "web" ? insets.top + spacing.md : spacing.md },
        { paddingLeft: insets.left + spacing.md, paddingRight: insets.right + spacing.md },
      ]}
    >
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.toast,
          { backgroundColor: palette.bg, borderColor: palette.border },
          { opacity, transform: [{ translateX }, { translateY }] },
        ]}
      >
        <Pressable
          style={styles.row}
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification"
        >
          <View
            style={[styles.iconChip, { backgroundColor: palette.chip, borderColor: colors.border }]}
          >
            <Feather name={icon} size={18} color={palette.tint} />
          </View>
          <View style={styles.textWrap}>
            {toast.title ? <Text style={styles.title}>{toast.title}</Text> : null}
            <Text style={styles.message}>{toast.message}</Text>
          </View>
          <Feather name="x" size={14} color={colors.textMuted} style={styles.closeIcon} />
        </Pressable>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              {
                backgroundColor: palette.tint,
                width: "100%",
                transformOrigin: "left",
                transform: [{ scaleX: progress }],
              },
            ]}
          />
        </View>
      </Animated.View>
    </View>
  )
}

function UndoFab({
  undo,
  hasToast,
  onDismiss,
}: {
  undo: UndoState
  hasToast: boolean
  onDismiss: () => void
}) {
  const insets = useSafeAreaInsets()
  const { inset: keyboardInset, isKeyboardVisible } = useKeyboardInset()
  const reduceMotion = useReduceMotion()
  const [opacity] = useState(() => new Animated.Value(0))
  const [translateY] = useState(() => new Animated.Value(12))
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const dismiss = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (reduceMotion) {
      opacity.setValue(0)
      onDismiss()
      return
    }
    Animated.timing(opacity, {
      toValue: 0,
      duration: 140,
      useNativeDriver: NATIVE_DRIVER,
    }).start(({ finished }) => {
      if (finished) onDismiss()
    })
  }, [opacity, onDismiss, reduceMotion])

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: NATIVE_DRIVER }),
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: NATIVE_DRIVER,
        bounciness: 0,
      }),
    ]).start()
    timerRef.current = setTimeout(dismiss, UNDO_TTL_MS)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleUndo = () => {
    undo.onUndo()
    dismiss()
  }

  const bottomOffset = Math.max(insets.bottom, keyboardInset)
  // Track the resting tab bar / LogDock height rather than a magic constant,
  // and lift above the Android bottom toast banner when both show together.
  const restingChrome = isKeyboardVisible ? 16 : layout.tabBarHeight + spacing.xl
  const toastClearance = Platform.OS === "android" && hasToast ? 84 : 0

  return (
    <View
      pointerEvents="box-none"
      style={[undoStyles.layer, { bottom: bottomOffset + restingChrome + toastClearance }]}
    >
      <Animated.View style={{ opacity, transform: [{ translateY }] }}>
        {/* Recovery is constructive: ink fill with a labeled action, never
            the destructive danger tone. The message lives in the toast
            above; this chip is the action itself. */}
        <Fab
          icon="rotate-ccw"
          label="Undo"
          size="sm"
          onPress={handleUndo}
          accessibilityLabel="Undo last change"
        />
      </Animated.View>
    </View>
  )
}
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null)
  const [undo, setUndo] = useState<UndoState | null>(null)
  const idRef = useRef(0)

  const showToast = useCallback((options: ToastOptions) => {
    idRef.current += 1
    setToast({ ...options, id: idRef.current })
    // The toast is visual-only otherwise. Announce the same text so VoiceOver
    // and TalkBack users get the success, warning or error.
    const announcement = [options.title, options.message].filter(Boolean).join(". ")
    if (announcement) AccessibilityInfo.announceForAccessibility(announcement)
  }, [])

  const showSuccess = useCallback(
    (message: string, title?: string) => showToast({ type: "success", message, title }),
    [showToast],
  )

  const showError = useCallback(
    (error: unknown, fallback?: string, title?: string) =>
      showToast({
        type: "error",
        title,
        message: getErrorMessage(error, fallback),
      }),
    [showToast],
  )

  const showInfo = useCallback(
    (message: string, title?: string) => showToast({ type: "info", message, title }),
    [showToast],
  )

  const showWarning = useCallback(
    (message: string, title?: string) => showToast({ type: "warning", message, title }),
    [showToast],
  )

  const showUndo = useCallback((message: string, onUndo: () => void) => {
    idRef.current += 1
    const id = idRef.current
    setToast({ id, type: "success", message })
    setUndo({ id, message, onUndo })
    AccessibilityInfo.announceForAccessibility(`${message} Undo available.`)
  }, [])

  const showUndoFab = useCallback((message: string, onUndo: () => void) => {
    idRef.current += 1
    setUndo({ id: idRef.current, message, onUndo })
    AccessibilityInfo.announceForAccessibility(`${message} Undo available.`)
  }, [])

  const dismissToast = useCallback(() => setToast(null), [])
  const dismissUndo = useCallback(() => setUndo(null), [])

  const value = useMemo(
    () => ({ showToast, showSuccess, showError, showInfo, showWarning, showUndo, showUndoFab }),
    [showToast, showSuccess, showError, showInfo, showWarning, showUndo, showUndoFab],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastHost toast={toast} onDismiss={dismissToast} />
      {undo ? (
        <UndoFab key={undo.id} undo={undo} hasToast={toast !== null} onDismiss={dismissUndo} />
      ) : null}
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error("useToast must be used within ToastProvider")
  return ctx
}

function toastIcon(type: ToastType): keyof typeof Feather.glyphMap {
  switch (type) {
    case "success":
      return "check-circle"
    case "error":
      return "alert-circle"
    case "warning":
      return "alert-triangle"
    default:
      return "info"
  }
}

function toastPalette(type: ToastType, colors: ColorPalette) {
  const tint =
    type === "success"
      ? colors.primary
      : type === "error"
        ? colors.danger
        : type === "warning"
          ? colors.warning
          : colors.primary
  return {
    tint,
    chip: chipTint(tint, 0.08),
    border: colors.border,
    bg: mixColors(colors.surface, tint, 0.08),
  }
}

const undoStyles = StyleSheet.create({
  layer: {
    position: "absolute",
    left: 20,
    alignItems: "flex-start",
    zIndex: 9999,
  },
})

const createToastStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    host: {
      position: "absolute",
      left: 0,
      right: 0,
      zIndex: 9999,
      alignItems: "center",
    },
    toast: {
      width: "100%",
      maxWidth: 420,
      borderRadius: radii.none,
      borderWidth: borders.width,
      overflow: "hidden",
      ...plateShadow(colors),
      elevation: 0,
    },
    row: {
      flexDirection: "row",
      alignItems: "flex-start",
      padding: spacing.md,
      paddingRight: spacing.md + spacing.xs,
      gap: spacing.sm + 2,
    },
    iconChip: {
      width: 44,
      height: 44,
      borderRadius: radii.none,
      borderWidth: borders.width,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    closeIcon: { flexShrink: 0, marginTop: 2 } as TextStyle,
    textWrap: { flex: 1, gap: 2 },
    title: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    message: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 18,
      fontFamily: fonts.mono,
      letterSpacing: 0.2,
    },
    progressTrack: {
      height: 3,
      backgroundColor: colors.surfaceAlt,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    progressFill: {
      height: "100%",
    },
  })
