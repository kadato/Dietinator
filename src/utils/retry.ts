/**
 * Retry policy: retry network/5xx/429 failures, never retry other 4xx.
 * The yazio package throws plain `Error("Error fetching `...` (401 Unauthorized)")`
 * without a `status` property, so the status is recovered from the message when absent.
 */
export function getErrorStatus(error: unknown): number | null {
  if (error && typeof error === "object") {
    const status = (error as { status?: unknown }).status
    if (typeof status === "number" && Number.isInteger(status)) return status
  }
  const message = error instanceof Error ? error.message : String(error)
  const match = /\((\d{3})[^)]*\)/.exec(message)
  return match ? Number(match[1]) : null
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  return (error as { name?: unknown }).name === "AbortError"
}

export function isRetriableError(error: unknown): boolean {
  if (isAbortError(error)) return false
  const status = getErrorStatus(error)
  if (status === null) return true // network failure, no status
  return status >= 500 || status === 429
}

function createAbortError(): Error {
  const err = new Error("Aborted")
  err.name = "AbortError"
  return err
}

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createAbortError())
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(createAbortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    signal?.addEventListener("abort", onAbort, { once: true })
  })
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 400,
  options?: { timeoutMs?: number; maxDelayMs?: number; signal?: AbortSignal },
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? 15000
  const maxDelayMs = options?.maxDelayMs ?? 10000
  const signal = options?.signal
  let lastError: unknown
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal?.aborted) throw createAbortError()
    try {
      return await withTimeout(fn(), timeoutMs, signal)
    } catch (error) {
      lastError = error
      if (signal?.aborted || !isRetriableError(error)) throw error
      if (attempt < maxAttempts - 1) {
        // Marc Brooker Full Jitter: uniform [0, min(cap, base * 2^attempt)].
        const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt)
        await waitWithAbort(Math.random() * cap, signal)
      }
    }
  }
  throw lastError
}

export function withTimeout<T>(promise: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) return Promise.reject(createAbortError())
  let timer: ReturnType<typeof setTimeout> | null = null
  let onAbort: (() => void) | null = null
  const racePromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Timed out after ${ms}ms`) as Error & { status?: number }
      reject(err)
    }, ms)
    if (signal) {
      onAbort = () => reject(createAbortError())
      signal.addEventListener("abort", onAbort, { once: true })
    }
  })
  return Promise.race([promise, racePromise]).finally(() => {
    if (timer) clearTimeout(timer)
    if (signal && onAbort) signal.removeEventListener("abort", onAbort)
  }) as Promise<T>
}
