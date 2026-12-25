import { useEffect, useState } from "react"

/**
 * Web implementation of the bundled Departure Mono loader. Metro resolves
 * this file instead of `web-fonts.ts` for web bundles only.
 *
 * Web registers one variable-weight face through the CSS Font Loading API.
 * The WOFF2 file downloads faster than the OTF and is used when its asset URI
 * resolves. The WOFF2 require lives here and nowhere else: if it ever enters
 * a native bundle, Gradle fails the release build with "Duplicate resources"
 * because both files map to one Android resource name. See `web-fonts.ts`.
 */
const FAMILY_DEPARTURE = "Departure Mono"

const FONT_SOURCE = require("../../assets/fonts/DepartureMono-Regular.otf")
// eslint-disable-next-line @typescript-eslint/no-require-imports
const FONT_SOURCE_WOFF2 = require("../../assets/fonts/DepartureMono-Regular.woff2")

let loadPromise: Promise<void> | null = null

function loadTerminalFont(): Promise<void> {
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    // Resolve the asset URI correctly on web. Metro's require can return
    // a numeric ID or an object, so use expo-asset to get the real URL.
    let assetUri: string | null = null
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Asset = require("expo-asset").Asset
      const woff2Uri = Asset.fromModule(FONT_SOURCE_WOFF2).uri as string | null
      assetUri = woff2Uri ?? (Asset.fromModule(FONT_SOURCE).uri as string)
    } catch {
      assetUri = null
    }
    if (!assetUri) return
    const face = new FontFace(FAMILY_DEPARTURE, `url(${assetUri})`, {
      weight: "100 900",
      display: "swap",
    })
    try {
      await face.load()
      document.fonts.add(face)
    } catch {
      // Keep the browser fallback font when the face cannot load.
    }
  })()
  return loadPromise
}

/** Starts the font load once per session; returns when faces are ready. */
export function useBundledTerminalFont(): boolean {
  const [loaded, setLoaded] = useState(() => loadPromise !== null)

  useEffect(() => {
    if (loaded) return
    let cancelled = false
    loadTerminalFont().finally(() => {
      if (!cancelled) setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [loaded])

  return loaded
}
