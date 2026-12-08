import { useCallback, useEffect, useRef, useState, useTransition } from "react"
import { searchFoodsRemote } from "@/services/yazio/foods"
import { searchLocalFoods } from "@/db/food-cache"
import { filterFoodsByQuery, mergeFoodResults, rankFoodResults } from "@/utils/food-search"
import { isAbortError } from "@/utils/retry"
import { useApp } from "@/context/AppContext"
import type { SearchFoodResult } from "@/types"

type Options<T> = {
  /** When false the hook clears its list and stops fetching (for example, a category toggle). */
  enabled?: boolean
  /** Loads the list when the query is empty (favorites, recents, suggestions...). */
  emptyQuery?: () => Promise<T[]>
  /** Local (SQLite) failures. Remote failures just flip `yazioAvailable`. */
  onError?: (error: unknown) => void
  /**
   * Local SQLite debounce in ms. Defaults to 40ms for raw queries.
   * Set 0 if the caller already debounces.
   */
  localDebounceMs?: number
  /** Remote YAZIO API debounce in ms. Default 180ms. */
  remoteDebounceMs?: number
  /** Scope key for the remote cache, such as the food database country. */
  cacheScope?: string
}

/**
 * Local-first food search: cached and prefix-narrowed matches render instantly,
 * while local SQLite and remote YAZIO searches run in parallel with cancellation
 * and patch in when ready. The latest request wins and stale requests are aborted.
 * `T` is the empty-query row type, either plain foods or usage rows with amounts.
 */
const MIN_REMOTE_QUERY_LENGTH = 2
const REMOTE_CACHE_SIZE = 40
const REMOTE_CACHE_TTL_MS = 10 * 60 * 1000

type RemoteCacheEntry = {
  scope: string
  query: string
  results: SearchFoodResult[]
  fetchedAt: number
}

const remoteCache = new Map<string, RemoteCacheEntry>()

function makeCacheKey(scope: string, normalizedQuery: string): string {
  return `${scope}\u0000${normalizedQuery}`
}

function getCachedRemote(scope: string, normalizedQuery: string): SearchFoodResult[] | undefined {
  const key = makeCacheKey(scope, normalizedQuery)
  const entry = remoteCache.get(key)
  if (!entry) return undefined
  if (Date.now() - entry.fetchedAt > REMOTE_CACHE_TTL_MS) {
    remoteCache.delete(key)
    return undefined
  }
  // Mark a hit as recently used so recent queries stay cached.
  remoteCache.delete(key)
  remoteCache.set(key, entry)
  return entry.results
}

function setCachedRemote(
  scope: string,
  normalizedQuery: string,
  results: SearchFoodResult[],
): void {
  const key = makeCacheKey(scope, normalizedQuery)
  remoteCache.delete(key)
  remoteCache.set(key, {
    scope,
    query: normalizedQuery,
    results,
    fetchedAt: Date.now(),
  })
  while (remoteCache.size > REMOTE_CACHE_SIZE) {
    const oldest = remoteCache.keys().next()
    if (oldest.done) break
    remoteCache.delete(oldest.value)
  }
}

/**
 * Find the most specific cached remote result whose query is a prefix of the
 * current query in the same scope and within the TTL. Filtering it locally gives
 * instant narrowing as the user keeps typing while the fresh network query is
 * in flight.
 */
function findPrefixRemoteMatches(
  scope: string,
  normalizedQuery: string,
  rawQuery: string,
): SearchFoodResult[] | undefined {
  const now = Date.now()
  let bestEntry: RemoteCacheEntry | undefined
  for (const entry of remoteCache.values()) {
    if (entry.scope !== scope) continue
    if (now - entry.fetchedAt > REMOTE_CACHE_TTL_MS) continue
    if (entry.query.length >= normalizedQuery.length) continue
    if (!normalizedQuery.startsWith(entry.query)) continue
    if (!bestEntry || entry.query.length > bestEntry.query.length) {
      bestEntry = entry
    }
  }
  if (!bestEntry || bestEntry.results.length === 0) return undefined
  const filtered = filterFoodsByQuery(bestEntry.results, rawQuery)
  return filtered.length > 0 ? rankFoodResults(filtered, rawQuery) : undefined
}

export function clearFoodSearchRemoteCache(): void {
  remoteCache.clear()
}

export function useFoodSearch<T = SearchFoodResult>(
  query: string,
  options?: Options<T>,
): { foods: T[]; loading: boolean; remoteLoading: boolean; refresh: () => void } {
  const { setYazioAvailable } = useApp()
  const enabled = options?.enabled ?? true
  const emptyQuery = options?.emptyQuery
  const onError = options?.onError
  const localDebounceMs = options?.localDebounceMs ?? 40
  const remoteDebounceMs = options?.remoteDebounceMs ?? 180
  const cacheScope = options?.cacheScope ?? ""

  const trimmedQuery = query.trim()
  const normalizedQuery = trimmedQuery.toLowerCase()
  const [foods, setFoods] = useState<T[]>([])
  const [loading, setLoading] = useState(false)
  const [remoteLoading, setRemoteLoading] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [nonce, setNonce] = useState(0)
  const requestRef = useRef(0)
  const handledNonceRef = useRef(0)

  const refresh = useCallback(() => setNonce((n) => n + 1), [])

  // Adjust state synchronously during render when inputs change so exact and
  // prefix cache hits, clears, and loading states reflect on frame 0 without
  // cascading setState-in-effect renders.
  const searchKey = `${enabled ? 1 : 0}\u0000${cacheScope}\u0000${trimmedQuery}\u0000${nonce}`
  const [prevSearchKey, setPrevSearchKey] = useState<string | null>(null)
  if (searchKey !== prevSearchKey) {
    const prevParts = prevSearchKey?.split("\u0000")
    const isForcedRefresh = prevParts !== undefined && prevParts[3] !== String(nonce)
    setPrevSearchKey(searchKey)
    if (!enabled) {
      setFoods([])
      setLoading(false)
      setRemoteLoading(false)
    } else if (!trimmedQuery) {
      setRemoteLoading(false)
      if (!emptyQuery) {
        setFoods([])
        setLoading(false)
      } else {
        setLoading(true)
      }
    } else {
      const exact = isForcedRefresh ? undefined : getCachedRemote(cacheScope, normalizedQuery)
      const prefix = exact
        ? undefined
        : findPrefixRemoteMatches(cacheScope, normalizedQuery, trimmedQuery)
      const willFetch = !exact && trimmedQuery.length >= MIN_REMOTE_QUERY_LENGTH
      if (exact) {
        setFoods(rankFoodResults(exact, trimmedQuery) as T[])
        setLoading(false)
        setRemoteLoading(false)
      } else if (prefix) {
        setFoods(prefix as T[])
        setLoading(false)
        setRemoteLoading(willFetch)
      } else {
        setLoading(true)
        setRemoteLoading(willFetch)
      }
    }
  }

  // Without an `emptyQuery` provider there is nothing to show for a blank
  // query, so present an empty list immediately rather than stale rows.
  const showResults = enabled && !(trimmedQuery === "" && !emptyQuery)

  useEffect(() => {
    if (!enabled) return
    const requestId = ++requestRef.current
    const controller = new AbortController()
    let cancelled = false
    const trimmed = trimmedQuery
    // `refresh()` bumps the nonce. Bypass the in-memory remote cache for that
    // run so focus and retry actually refetch instead of replaying old rows.
    const forceRemote = nonce !== handledNonceRef.current
    handledNonceRef.current = nonce

    const isCurrent = () => requestId === requestRef.current && !cancelled

    if (!trimmed) {
      if (!emptyQuery) return
      void (async () => {
        try {
          const items = await emptyQuery()
          if (!isCurrent()) return
          setFoods(items)
        } catch (error) {
          if (isCurrent()) onError?.(error)
        } finally {
          if (isCurrent()) setLoading(false)
        }
      })()
      return () => {
        cancelled = true
        controller.abort()
      }
    }

    const normalized = trimmed.toLowerCase()
    const exactRemote = forceRemote ? undefined : getCachedRemote(cacheScope, normalized)
    const prefixRemote = exactRemote
      ? undefined
      : findPrefixRemoteMatches(cacheScope, normalized, trimmed)
    const willFetchRemote = !exactRemote && trimmed.length >= MIN_REMOTE_QUERY_LENGTH

    // Track local results in a promise so the parallel remote search can merge
    // against them without waiting for local SQLite before starting the HTTP call.
    let resolveLocalDone: (items: SearchFoodResult[]) => void = () => undefined
    const localDone = new Promise<SearchFoodResult[]>((resolve) => {
      resolveLocalDone = resolve
    })
    let remoteResolved = Boolean(exactRemote)

    const effectiveLocalDelay = exactRemote || forceRemote ? 0 : localDebounceMs
    const localTimer = setTimeout(() => {
      void (async () => {
        try {
          const cached = await searchLocalFoods(trimmed)
          resolveLocalDone(cached)
          if (!isCurrent()) return
          setLoading(false)
          if (exactRemote) {
            startTransition(() => setFoods(mergeFoodResults(cached, exactRemote, trimmed) as T[]))
            setYazioAvailable(true)
          } else if (!remoteResolved) {
            const next = prefixRemote ? mergeFoodResults(cached, prefixRemote, trimmed) : cached
            startTransition(() => setFoods(next as T[]))
          }
        } catch (error) {
          resolveLocalDone([])
          if (isCurrent()) {
            setLoading(false)
            onError?.(error)
          }
        }
      })()
    }, effectiveLocalDelay)

    let remoteTimer: ReturnType<typeof setTimeout> | null = null
    if (willFetchRemote) {
      const effectiveRemoteDelay = forceRemote ? 0 : remoteDebounceMs
      remoteTimer = setTimeout(() => {
        void (async () => {
          try {
            const remote = await searchFoodsRemote(trimmed, undefined, {
              signal: controller.signal,
            })
            if (!isCurrent()) return
            remoteResolved = true
            setCachedRemote(cacheScope, normalized, remote)
            const local = await localDone
            if (!isCurrent()) return
            startTransition(() => setFoods(mergeFoodResults(local, remote, trimmed) as T[]))
            setRemoteLoading(false)
            setYazioAvailable(true)
          } catch (error) {
            if (isAbortError(error) || !isCurrent()) return
            remoteResolved = true
            setRemoteLoading(false)
            setYazioAvailable(false)
          }
        })()
      }, effectiveRemoteDelay)
    }

    return () => {
      cancelled = true
      clearTimeout(localTimer)
      if (remoteTimer) clearTimeout(remoteTimer)
      controller.abort()
      resolveLocalDone([])
    }
  }, [
    cacheScope,
    enabled,
    emptyQuery,
    localDebounceMs,
    nonce,
    onError,
    remoteDebounceMs,
    setYazioAvailable,
    trimmedQuery,
  ])

  return {
    foods: showResults ? foods : [],
    loading: showResults ? loading || isPending : false,
    remoteLoading: showResults ? remoteLoading : false,
    refresh,
  }
}
