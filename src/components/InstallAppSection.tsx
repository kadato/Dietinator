import { useCallback, useRef, useState } from "react"
import { Pressable, View } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useWebInstall } from "@/hooks/useWebInstall"
import { promptWebInstall } from "@/utils/web-install"
import { SettingsSection } from "@/components/SettingsSection"
import { useTheme } from "@/hooks/useTheme"
import { borders, fonts, radii } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

const STATUS_ID = "dietinator-install-status"

/**
 * Settings row that installs Dietinator as a web app.
 *
 * Renders nothing until `navigator.install()` exists or a
 * `beforeinstallprompt` event has been captured. Browsers with neither
 * mechanism never see a control that cannot install anything. The
 * already-installed app never sees one either.
 *
 * The install call stays synchronous inside the press handler. Awaiting
 * anything first loses transient user activation and the platform call
 * rejects with `NotAllowedError`.
 */
export function InstallAppSection() {
  const { canInstall } = useWebInstall()
  const { colors } = useTheme()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const statusRef = useRef<View>(null)

  const focusStatus = useCallback(() => {
    // Run after the status renders and the pressed row is gone, so focus
    // lands on the status instead of dropping to the top of the page.
    setTimeout(() => {
      try {
        const node = statusRef.current as unknown as HTMLElement | null
        if (typeof node?.focus === "function") {
          node.focus()
          return
        }
      } catch {
        // Fall through to the DOM lookup.
      }
      try {
        document.getElementById(STATUS_ID)?.focus()
      } catch {
        // Focus stays where it is. The status text is still announced.
      }
    }, 0)
  }, [])

  const handlePress = useCallback(() => {
    if (busy) return
    setBusy(true)
    setStatus(null)
    // Call synchronously. Do not await anything before promptWebInstall().
    promptWebInstall()
      .then(
        (result) => {
          switch (result.kind) {
            case "navigator-installed":
              setStatus("The app was installed or opened.")
              focusStatus()
              break
            case "prompt-accepted":
              setStatus("The app was installed.")
              focusStatus()
              break
            case "prompt-dismissed":
              setStatus("Installation canceled.")
              focusStatus()
              break
            case "aborted":
              // Cancellation is an expected choice. Keep the row to retry.
              setStatus("Installation did not complete.")
              break
            case "unavailable":
              setStatus("Installation could not start.")
              break
          }
        },
        (error: unknown) => {
          // Log the error. Show a generic status.
          console.error(error)
          setStatus("Installation could not start.")
        },
      )
      .finally(() => setBusy(false))
  }, [busy, focusStatus])

  if (!canInstall && !status) return null

  return (
    <SettingsSection title="Install app">
      {canInstall ? (
        <Pressable
          onPress={handlePress}
          // Use accessibilityState for aria-disabled. Do not use disabled.
          // Focus stays on the row while the install dialog is busy.
          accessibilityState={{ disabled: busy }}
          accessibilityRole="button"
          accessibilityLabel="Install Dietinator"
          className="flex-row items-center gap-3.5 px-4 py-3.5 active:bg-background-100"
          style={{ opacity: busy ? 0.6 : 1 }}
        >
          <Box
            className="h-10 w-10 shrink-0 items-center justify-center rounded-none border"
            style={{
              backgroundColor: colors.surfaceAlt,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
            }}
          >
            <Feather name="download" size={20} color={colors.primary} />
          </Box>
          <Box className="min-w-0 flex-1">
            <Text size="sm" style={{ color: colors.text }}>
              Dietinator
            </Text>
            <Text size="xs" className="mt-0.5 leading-4" style={{ color: colors.textMuted }}>
              Add to your home screen
            </Text>
          </Box>
        </Pressable>
      ) : null}
      {status ? (
        <View
          ref={statusRef}
          nativeID={STATUS_ID}
          accessibilityLiveRegion="polite"
          {...({ tabIndex: -1 } as object)}
          className="px-4 py-3.5"
        >
          <Text size="sm" style={{ color: colors.text, fontFamily: fonts.mono, lineHeight: 20 }}>
            {status}
          </Text>
        </View>
      ) : null}
    </SettingsSection>
  )
}
