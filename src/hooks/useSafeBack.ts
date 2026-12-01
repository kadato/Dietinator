import { useCallback, useEffect, useRef } from "react"
import { useIsFocused, useRouter } from "expo-router"

/**
 * Returns a callback that pops the navigation stack if possible,
 * or safely replaces with the main tabs route when opened directly.
 *
 * The callback is a no-op when this screen is not focused. Saves and other
 * async work can resolve after the user already backed out, and a late pop
 * would close the screen above this one.
 */
export function useSafeBack(fallbackRoute: string = "/(tabs)"): () => void {
  const router = useRouter()
  const isFocused = useIsFocused()
  const focusedRef = useRef(isFocused)

  useEffect(() => {
    focusedRef.current = isFocused
  }, [isFocused])

  return useCallback(() => {
    if (!focusedRef.current) return
    if (router.canGoBack()) {
      router.back()
    } else {
      router.replace(fallbackRoute as never)
    }
  }, [fallbackRoute, router])
}
