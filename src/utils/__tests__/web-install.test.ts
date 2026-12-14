import { Platform } from "react-native"

type FakePromptEvent = {
  preventDefault: jest.Mock
  prompt: jest.Mock
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>
}

const realOS = Platform.OS

function setOS(os: string) {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true })
}

function makePromptEvent(outcome: "accepted" | "dismissed"): FakePromptEvent {
  return {
    preventDefault: jest.fn(),
    prompt: jest.fn().mockResolvedValue(undefined),
    userChoice: Promise.resolve({ outcome, platform: "web" }),
  }
}

function setupEnv(
  opts: {
    navigatorInstall?: jest.Mock
    standalone?: boolean
    earlyPrompt?: FakePromptEvent
  } = {},
) {
  const handlers = new Map<string, (event: unknown) => void>()
  const fakeWindow: Record<string, unknown> = {
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      handlers.set(type, fn)
    },
    matchMedia: () => ({
      matches: !!opts.standalone,
      addEventListener: jest.fn(),
    }),
  }
  if (opts.earlyPrompt) {
    fakeWindow["__dietinatorDeferredInstallPrompt"] = opts.earlyPrompt
  }

  class FakeNavigator {}
  if (opts.navigatorInstall) {
    Object.assign(FakeNavigator.prototype, { install: opts.navigatorInstall })
  }

  Object.defineProperty(globalThis, "window", { value: fakeWindow, configurable: true })
  Object.defineProperty(globalThis, "Navigator", { value: FakeNavigator, configurable: true })
  Object.defineProperty(globalThis, "navigator", {
    value: new FakeNavigator(),
    configurable: true,
  })

  return {
    fakeWindow,
    fire(type: string, event: unknown) {
      handlers.get(type)?.(event)
    },
  }
}

function loadModule(): typeof import("../web-install") {
  jest.resetModules()
  // The reset registry reloads react-native with its default OS, so set
  // `web` on that fresh copy before loading the module under test.
  // Use require here. This Jest setup runs CommonJS.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const freshPlatform = (require("react-native") as typeof import("react-native")).Platform
  Object.defineProperty(freshPlatform, "OS", { value: "web", configurable: true })
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("../web-install") as typeof import("../web-install")
}

describe("web-install", () => {
  beforeEach(() => {
    setOS("web")
  })

  afterEach(() => {
    setOS(realOS)
  })

  it("stays unavailable when neither mechanism exists", async () => {
    setupEnv()
    const mod = await loadModule()
    mod.initWebInstall()
    expect(mod.getWebInstallSnapshot().canInstall).toBe(false)
    await expect(mod.promptWebInstall()).resolves.toEqual({ kind: "unavailable" })
  })

  it("prefers navigator.install and calls it synchronously", async () => {
    const install = jest.fn().mockResolvedValue(undefined)
    setupEnv({ navigatorInstall: install })
    const mod = await loadModule()
    mod.initWebInstall()
    expect(mod.getWebInstallSnapshot()).toEqual({
      canInstall: true,
      isStandalone: false,
      supportsNavigatorInstall: true,
    })

    const pending = mod.promptWebInstall()
    // Called before any await, so transient user activation is preserved.
    expect(install).toHaveBeenCalledTimes(1)
    await expect(pending).resolves.toEqual({ kind: "navigator-installed" })
    expect(mod.getWebInstallSnapshot().canInstall).toBe(false)
  })

  it("keeps the control after a navigator.install abort", async () => {
    const abort = new Error("canceled")
    abort.name = "AbortError"
    const install = jest.fn().mockRejectedValue(abort)
    setupEnv({ navigatorInstall: install })
    const mod = await loadModule()
    mod.initWebInstall()

    await expect(mod.promptWebInstall()).resolves.toEqual({ kind: "aborted" })
    expect(mod.getWebInstallSnapshot().canInstall).toBe(true)
  })

  it("surfaces non-abort navigator.install failures", async () => {
    const install = jest.fn().mockRejectedValue(new Error("bad manifest"))
    setupEnv({ navigatorInstall: install })
    const mod = await loadModule()
    mod.initWebInstall()

    await expect(mod.promptWebInstall()).rejects.toThrow("bad manifest")
    expect(mod.getWebInstallSnapshot().canInstall).toBe(true)
  })

  it("falls back to the deferred beforeinstallprompt and clears it after use", async () => {
    const env = setupEnv()
    const mod = await loadModule()
    mod.initWebInstall()
    expect(mod.getWebInstallSnapshot().canInstall).toBe(false)

    const promptEvent = makePromptEvent("accepted")
    env.fire("beforeinstallprompt", promptEvent)
    expect(promptEvent.preventDefault).toHaveBeenCalledTimes(1)
    expect(mod.getWebInstallSnapshot().canInstall).toBe(true)

    const pending = mod.promptWebInstall()
    expect(promptEvent.prompt).toHaveBeenCalledTimes(1)
    await expect(pending).resolves.toEqual({ kind: "prompt-accepted" })
    expect(mod.getWebInstallSnapshot().canInstall).toBe(false)

    // The event is single-use. A second call finds no prompt to show.
    await expect(mod.promptWebInstall()).resolves.toEqual({ kind: "unavailable" })
    expect(promptEvent.prompt).toHaveBeenCalledTimes(1)
  })

  it("reports a dismissed deferred prompt", async () => {
    const env = setupEnv()
    const mod = await loadModule()
    mod.initWebInstall()
    env.fire("beforeinstallprompt", makePromptEvent("dismissed"))

    await expect(mod.promptWebInstall()).resolves.toEqual({ kind: "prompt-dismissed" })
    expect(mod.getWebInstallSnapshot().canInstall).toBe(false)
  })

  it("adopts a prompt captured before the bundle loaded", async () => {
    const early = makePromptEvent("accepted")
    setupEnv({ earlyPrompt: early })
    const mod = await loadModule()
    mod.initWebInstall()
    expect(mod.getWebInstallSnapshot().canInstall).toBe(true)

    await expect(mod.promptWebInstall()).resolves.toEqual({ kind: "prompt-accepted" })
    expect(early.prompt).toHaveBeenCalledTimes(1)
  })

  it("hides the control when already running standalone", async () => {
    const install = jest.fn().mockResolvedValue(undefined)
    setupEnv({ navigatorInstall: install, standalone: true })
    const mod = await loadModule()
    mod.initWebInstall()

    expect(mod.getWebInstallSnapshot().isStandalone).toBe(true)
    expect(mod.getWebInstallSnapshot().canInstall).toBe(false)
    await expect(mod.promptWebInstall()).resolves.toEqual({ kind: "unavailable" })
    expect(install).not.toHaveBeenCalled()
  })

  it("hides the control after appinstalled", async () => {
    const env = setupEnv()
    const mod = await loadModule()
    mod.initWebInstall()
    env.fire("beforeinstallprompt", makePromptEvent("accepted"))
    expect(mod.getWebInstallSnapshot().canInstall).toBe(true)

    env.fire("appinstalled", {})
    expect(mod.getWebInstallSnapshot().canInstall).toBe(false)
  })

  it("notifies subscribers when availability changes", async () => {
    const env = setupEnv()
    const mod = await loadModule()
    mod.initWebInstall()
    const listener = jest.fn()
    const unsubscribe = mod.subscribeWebInstall(listener)

    env.fire("beforeinstallprompt", makePromptEvent("accepted"))
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    env.fire("appinstalled", {})
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
