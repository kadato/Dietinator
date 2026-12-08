import { Platform } from "react-native"

/** Official API base baked into the `yazio` npm package. */
export const YAZIO_API_BASE = "https://yzapi.yazio.com/v15"

/** Same-origin prefix handled by Metro dev middleware (see metro.config.js). */
export const YAZIO_WEB_PROXY_PREFIX = "/api/yazio"

declare global {
  var __dietinatorYazioWebFetchInstalled: boolean | undefined
}

function toProxiedUrl(url: string): string {
  if (!url.startsWith(YAZIO_API_BASE)) return url
  return `${YAZIO_WEB_PROXY_PREFIX}${url.slice(YAZIO_API_BASE.length)}`
}

/**
 * On web, route YAZIO `fetch` calls through the Metro dev server proxy so the
 * browser never talks to yzapi.yazio.com directly (CORS blocks that origin).
 *
 * Only installs in a real browser: the dev-server / SSR render process also
 * reports `Platform.OS === "web"`, and rewriting `globalThis.fetch` there would
 * break the proxy's own outbound fetch (absolute YAZIO URLs get rewritten to
 * the relative `/api/yazio/...` path, which the server-side fetch rejects).
 */
export function installYazioWebFetch(): void {
  if (Platform.OS !== "web") return
  if (typeof window === "undefined") return
  if (globalThis.__dietinatorYazioWebFetchInstalled) return

  const nativeFetch = globalThis.fetch.bind(globalThis)

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === "string") {
      return nativeFetch(toProxiedUrl(input), init)
    }
    if (input instanceof URL) {
      const href = input.href
      if (href.startsWith(YAZIO_API_BASE)) {
        return nativeFetch(toProxiedUrl(href), init)
      }
      return nativeFetch(input, init)
    }
    if (input instanceof Request && input.url.startsWith(YAZIO_API_BASE)) {
      const reqInit: RequestInit = {
        method: input.method,
        headers: input.headers,
        mode: input.mode === "navigate" ? "cors" : input.mode,
        credentials: input.credentials,
        cache: input.cache,
        redirect: input.redirect,
        referrer: input.referrer,
        referrerPolicy: input.referrerPolicy,
        integrity: input.integrity,
        keepalive: input.keepalive,
        signal: input.signal,
        ...init,
      }
      if (input.method !== "GET" && input.method !== "HEAD" && !reqInit.body && input.body) {
        reqInit.body = await input.clone().arrayBuffer()
      }
      return nativeFetch(toProxiedUrl(input.url), reqInit)
    }
    return nativeFetch(input, init)
  }

  globalThis.__dietinatorYazioWebFetchInstalled = true
}
