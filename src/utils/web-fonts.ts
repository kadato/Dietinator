import { useEffect, useState } from "react"
import { Platform } from "react-native"
import * as Font from "expo-font"

/**
 * Bundled terminal face: Departure Mono, a single-weight pixel monospace.
 * It ships one Regular outline, so every weight descriptor maps to that one
 * file. This stops the OS from synthesizing faux bold, which smears pixel
 * glyphs.
 *
 * Native loads the OTF via expo-font so the family resolves on Android and
 * iOS without needing android/app/src/main/assets/fonts.
 *
 * Platform split: the web implementation lives in `web-fonts.web.ts`, which
 * requires the WOFF2 file for smaller downloads. That require must never
 * enter a native bundle: Metro would copy both the OTF and the WOFF2 into
 * the APK under the same resource name and Gradle fails the release build
 * with "Duplicate resources". Metro resolves `.web.ts` for web only, so the
 * WOFF2 stays web-only by construction.
 */
const FAMILY_DEPARTURE = "Departure Mono"

const FONT_SOURCE = require("../../assets/fonts/DepartureMono-Regular.otf")

let nativeLoaded = false

/** Starts the font load once per session; returns when faces are ready. */
export function useBundledTerminalFont(): boolean {
  const [loaded, setLoaded] = useState(() => {
    if (Platform.OS === "web") return true
    return nativeLoaded
  })

  useEffect(() => {
    if (Platform.OS === "web") return
    if (nativeLoaded) return
    let cancelled = false
    const fallback = setTimeout(() => {
      if (!cancelled) {
        console.warn("[fonts] Departure Mono load timed out after 5s, showing fallback")
        setLoaded(true)
      }
    }, 5000)
    ;(async () => {
      try {
        // Ensure the asset is downloaded first (important on first install).
        try {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const Asset = require("expo-asset").Asset
          await Asset.loadAsync(FONT_SOURCE)
        } catch {}
        // Register only the referenced families, spaced and unspaced. Font
        // weights are already coerced to "400" by applyFontPatch().
        await Font.loadAsync({
          [FAMILY_DEPARTURE]: FONT_SOURCE,
          DepartureMono: FONT_SOURCE,
        })
        nativeLoaded = true
        console.log("[fonts] Departure Mono loaded")
        if (!cancelled) setLoaded(true)
      } catch (error) {
        console.warn("[fonts] Departure Mono failed to load", String(error))
        if (!cancelled) setLoaded(true)
      } finally {
        clearTimeout(fallback)
      }
    })()
    return () => {
      cancelled = true
      clearTimeout(fallback)
    }
  }, [])

  return loaded
}
