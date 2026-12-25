import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AiAssistant,
  visibleMessages,
  type PendingConfirmation,
  type TurnCallbacks,
} from "@/services/ai/assistant"
import type { AiChatMessage } from "@/types"

/**
 * Stateful wrapper around the AiAssistant singleton-per-screen. Exposes the
 * visible conversation, busy/pending flags, and the actions the chat UI needs.
 */
export function useAiChat() {
  const assistantRef = useRef<AiAssistant | null>(null)
  const busyRef = useRef(false)
  const [messages, setMessages] = useState<AiChatMessage[]>([])
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<PendingConfirmation[]>([])

  const getAssistant = useCallback(() => {
    if (!assistantRef.current) assistantRef.current = new AiAssistant()
    return assistantRef.current
  }, [])

  const refresh = useCallback(async () => {
    const all = await getAssistant().loadHistory()
    setMessages(visibleMessages(all))
  }, [getAssistant])

  useEffect(() => {
    // History is best-effort; a transient DB error must not surface as an
    // unhandled rejection (for example the SQLite worker re-initializing on
    // web after a page reload).
    void refresh().catch(() => undefined)
  }, [refresh])

  const syncFromMemory = useCallback(() => {
    setMessages(visibleMessages(getAssistant().getMessages()))
  }, [getAssistant])

  const callbacks = useMemo<TurnCallbacks>(
    () => ({
      onMessages: syncFromMemory,
      onConfirmation: (next) => setPending(next),
      onTurnEnd: () => {
        busyRef.current = false
        setBusy(false)
      },
    }),
    [syncFromMemory],
  )

  const send = useCallback(
    async (text: string) => {
      if (!text.trim()) return
      const assistant = getAssistant()
      if (busyRef.current || assistant.isBusy()) return
      busyRef.current = true
      setBusy(true)
      try {
        await assistant.sendMessage(text, callbacks)
      } finally {
        // sendMessage returns early for a disabled provider or invalid prompt
        // without firing onTurnEnd.
        busyRef.current = false
        setBusy(false)
        setPending(assistant.getPendingConfirmation())
      }
    },
    [callbacks, getAssistant],
  )

  const stop = useCallback(() => {
    getAssistant().cancel()
    busyRef.current = false
    setBusy(false)
  }, [getAssistant])

  const confirm = useCallback(
    async (approved: boolean) => {
      const assistant = getAssistant()
      if (busyRef.current || !assistant.hasPendingConfirmation()) return
      busyRef.current = true
      setBusy(true)
      try {
        await assistant.resolveConfirmation(approved, callbacks)
      } finally {
        busyRef.current = false
        setBusy(false)
        setPending(assistant.getPendingConfirmation())
      }
    },
    [callbacks, getAssistant],
  )

  const clear = useCallback(async () => {
    await getAssistant().clearHistory()
    setPending([])
    busyRef.current = false
    setBusy(false)
    await refresh()
  }, [getAssistant, refresh])

  return {
    messages,
    busy,
    pending,
    send,
    stop,
    confirm,
    clear,
  }
}
