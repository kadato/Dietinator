import { useEffect, useRef } from "react"
import { Platform } from "react-native"

type Dialog = { id: number; close: () => void }

/**
 * Web/desktop affordance: close a modal with the Escape key. Native platforms
 * already close via system back (Android) or swipe (iOS), so the listener is
 * web-only.
 *
 * Dialogs stack. A date picker opened from the water or weight modal is the
 * topmost dialog, so Escape must close only that one. Each visible dialog
 * pushes an entry and only the last entry is called. A single window listener
 * is installed while at least one dialog is open.
 */
const stack: Dialog[] = []
let nextId = 0

function onKeyDown(event: KeyboardEvent) {
  if (event.key !== "Escape") return
  const top = stack[stack.length - 1]
  if (top) top.close()
}

export function useEscapeToClose(visible: boolean, onClose: () => void) {
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (Platform.OS !== "web" || !visible) return
    const entry: Dialog = {
      id: ++nextId,
      close: () => closeRef.current(),
    }
    stack.push(entry)
    if (stack.length === 1) window.addEventListener("keydown", onKeyDown)
    return () => {
      const index = stack.findIndex((item) => item.id === entry.id)
      if (index !== -1) stack.splice(index, 1)
      if (stack.length === 0) window.removeEventListener("keydown", onKeyDown)
    }
  }, [visible])
}
