import { Platform } from "react-native"

/**
 * Web Install API store with a `beforeinstallprompt` fallback.
 *
 * `navigator.install()` and the `<install>` element ship in no major browser
 * yet. The install control stays hidden until `navigator.install()` exists
 * or a `beforeinstallprompt` event has been captured. Browsers with neither
 * mechanism still show their own install UI. The custom Settings row is used
 * instead of the `<install>` element because it has to match the other
 * Settings rows.
 *
 * `promptWebInstall` must be called synchronously from the click handler.
 * Calling `navigator.install()` or the deferred prompt after an await loses
 * transient user activation and rejects with `NotAllowedError`.
 */

/**
 * Minimal shape of the legacy deferred-prompt event.
 * The TypeScript DOM library does not define it.
 */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>
}

type NavigatorInstall = {
  install: (options?: { manifest?: string; manifestId?: string }) => Promise<void>
}

export type WebInstallState = {
  /** A supported mechanism can install the app right now. */
  canInstall: boolean
  /** The page is already running as the installed app. */
  isStandalone: boolean
  /** `navigator.install()` exists, so it wins over the deferred prompt. */
  supportsNavigatorInstall: boolean
}

export type PromptWebInstallResult =
  | { kind: "navigator-installed" }
  | { kind: "prompt-accepted" }
  | { kind: "prompt-dismissed" }
  | { kind: "aborted" }
  | { kind: "unavailable" }

const EARLY_PROMPT_KEY = "__dietinatorDeferredInstallPrompt"

let initialized = false
let standalone = false
let installed = false
let supportsNavigatorInstall = false
let deferredPrompt: BeforeInstallPromptEvent | undefined
let snapshot: WebInstallState = {
  canInstall: false,
  isStandalone: false,
  supportsNavigatorInstall: false,
}

const listeners = new Set<() => void>()

function isWeb(): boolean {
  return Platform.OS === "web" && typeof window !== "undefined" && typeof navigator !== "undefined"
}

function readStandalone(): boolean {
  try {
    if (typeof window.matchMedia === "function") {
      if (window.matchMedia("(display-mode: standalone)").matches) return true
      if (window.matchMedia("(display-mode: window-controls-overlay)").matches) return true
    }
  } catch {
    // matchMedia is best-effort. Fall through to the iOS flag.
  }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function computeSnapshot(): WebInstallState {
  return {
    canInstall: !standalone && !installed && (supportsNavigatorInstall || !!deferredPrompt),
    isStandalone: standalone,
    supportsNavigatorInstall,
  }
}

function notify(): void {
  const next = computeSnapshot()
  if (
    next.canInstall === snapshot.canInstall &&
    next.isStandalone === snapshot.isStandalone &&
    next.supportsNavigatorInstall === snapshot.supportsNavigatorInstall
  ) {
    return
  }
  snapshot = next
  for (const listener of [...listeners]) listener()
}

function earlyPromptWindow(): (Window & Record<string, unknown>) | undefined {
  return typeof window === "undefined"
    ? undefined
    : (window as unknown as Window & Record<string, unknown>)
}

function adoptEarlyPrompt(): void {
  const win = earlyPromptWindow()
  const early = win?.[EARLY_PROMPT_KEY] as BeforeInstallPromptEvent | undefined
  if (early && !deferredPrompt) {
    deferredPrompt = early
  }
}

function clearEarlyPrompt(): void {
  const win = earlyPromptWindow()
  if (win) delete win[EARLY_PROMPT_KEY]
}

function handleBeforeInstallPrompt(event: Event): void {
  event.preventDefault()
  deferredPrompt = event as BeforeInstallPromptEvent
  notify()
}

function handleAppInstalled(): void {
  installed = true
  deferredPrompt = undefined
  clearEarlyPrompt()
  notify()
}

/**
 * Registers listeners on the first call. Safe to call on every mount and
 * every subscribe. Also called from the app root so a prompt fired before
 * the user opens Settings is not lost.
 */
export function initWebInstall(): void {
  if (initialized || !isWeb()) return
  initialized = true

  supportsNavigatorInstall =
    typeof Navigator !== "undefined" &&
    typeof (Navigator.prototype as Partial<NavigatorInstall>).install === "function"

  standalone = readStandalone()
  try {
    const query = window.matchMedia("(display-mode: standalone)")
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", () => {
        standalone = readStandalone()
        notify()
      })
    }
  } catch {
    // Standalone state stays at its initial read.
  }

  adoptEarlyPrompt()
  window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt)
  window.addEventListener("appinstalled", handleAppInstalled)
  snapshot = computeSnapshot()
}

export function subscribeWebInstall(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getWebInstallSnapshot(): WebInstallState {
  return snapshot
}

export const SERVER_WEB_INSTALL_SNAPSHOT: WebInstallState = {
  canInstall: false,
  isStandalone: false,
  supportsNavigatorInstall: false,
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  )
}

/**
 * Start installation from the mechanism available right now. The platform
 * call happens synchronously in this function, so the caller must invoke it
 * directly from its click handler with no await in between.
 *
 * Rejects with the platform error for failures other than cancellation.
 * The caller logs the error and shows a generic status.
 */
export function promptWebInstall(): Promise<PromptWebInstallResult> {
  if (!isWeb()) return Promise.resolve({ kind: "unavailable" })
  initWebInstall()
  if (standalone || installed) return Promise.resolve({ kind: "unavailable" })

  if (supportsNavigatorInstall) {
    const nav = navigator as Navigator & NavigatorInstall
    let attempt: Promise<void>
    try {
      attempt = nav.install()
    } catch (error) {
      return Promise.reject(error)
    }
    return attempt.then(
      (): PromptWebInstallResult => {
        // Resolved also covers opening an already installed app. The page
        // cannot tell the two cases apart, so the control hides either way.
        installed = true
        deferredPrompt = undefined
        clearEarlyPrompt()
        notify()
        return { kind: "navigator-installed" }
      },
      (error: unknown): PromptWebInstallResult => {
        if (isAbortError(error)) return { kind: "aborted" }
        throw error
      },
    )
  }

  if (deferredPrompt) {
    // The event is single-use. Save and clear it before awaiting the
    // choice. Do not notify yet. The snapshot must keep the control
    // mounted while the browser dialog is open.
    const promptEvent = deferredPrompt
    deferredPrompt = undefined
    clearEarlyPrompt()
    let prompting: Promise<void>
    try {
      prompting = promptEvent.prompt()
    } catch (error) {
      notify()
      return Promise.reject(error)
    }
    return prompting
      .then(() => promptEvent.userChoice)
      .then(
        (choice): PromptWebInstallResult => {
          notify()
          return choice.outcome === "accepted"
            ? { kind: "prompt-accepted" }
            : { kind: "prompt-dismissed" }
        },
        (error: unknown): PromptWebInstallResult => {
          notify()
          if (isAbortError(error)) return { kind: "aborted" }
          throw error
        },
      )
  }

  return Promise.resolve({ kind: "unavailable" })
}
