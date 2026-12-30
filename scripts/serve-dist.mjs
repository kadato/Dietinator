#!/usr/bin/env node
/**
 * Static server for the web export (`npm run build:web` writes `dist/`).
 *
 * - Serves `dist/` with the COEP/COOP headers wa-sqlite needs (SharedArrayBuffer)
 * - Proxies `/api/yazio/*` to the YAZIO API exactly like the Metro dev middleware,
 *   so the production web build keeps the same online behavior as `npm start`
 * - Compresses static assets with Brotli or Gzip
 *
 * Usage: npm run serve:web   (PORT env overrides the default 8082)
 */
import { createServer } from "node:http"
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, normalize, relative, resolve, sep } from "node:path"
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib"
import { fileURLToPath } from "node:url"
import { createRequire } from "node:module"

// MCP server + agent snapshot bridge (shared with the Metro dev middleware).
const require = createRequire(import.meta.url)
const { createSnapshotStore, createAgentMiddleware } = require("./mcp-server.cjs")
const { YAZIO_PROXY_PREFIX, proxyYazioRequest } = require("./yazio-proxy.cjs")

const HOST = process.env.HOST ?? "127.0.0.1"
const PORT = Number(process.env.PORT ?? 8082)
const ROOT = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "..",
  process.env.DIST_DIR ?? "dist",
)
const ROOT_PREFIX = ROOT.endsWith(sep) ? ROOT : `${ROOT}${sep}`

const BROTLI_QUALITY = 5

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".otf": "font/otf",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
}

function serveStatic(req, res, urlPath) {
  let filePath = normalize(join(ROOT, urlPath))
  if (filePath !== ROOT && !filePath.startsWith(ROOT_PREFIX)) {
    res.statusCode = 403
    res.end("Forbidden")
    return
  }
  // Resolve the request to a concrete file. SPA routes fall back to
  // dist/index.html; direct .html misses are 404s.
  const resolveFile = () => {
    if (existsSync(filePath) && statSync(filePath).isFile()) return true
    if (urlPath === "/" || !filePath.endsWith(".html")) {
      const index = join(filePath, "index.html")
      if (existsSync(index) && statSync(index).isFile()) {
        filePath = index
        return true
      }
      filePath = join(ROOT, "index.html")
      return existsSync(filePath) && statSync(filePath).isFile()
    }
    return false
  }
  if (!resolveFile()) {
    // dist/index.html itself is gone: a `build:web` wiped dist and has not
    // written the shell yet. Answer 503 so pollers back off instead of
    // getting stack traces and 502s.
    if (filePath === join(ROOT, "index.html")) {
      res.statusCode = 503
      res.setHeader("Retry-After", "2")
      res.setHeader("Content-Type", "text/plain")
      res.end("Rebuild in progress")
      return
    }
    res.statusCode = 404
    res.setHeader("Content-Type", "text/html; charset=utf-8")
    res.setHeader("Cache-Control", "no-cache")
    res.end(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Not found - Dietinator</title></head><body style="font-family:monospace;padding:32px"><h1>Page not found</h1><p>That address does not exist in this tracker. Your diary is safe.</p><p><a href="/">Go home</a> - <a href="/login">Sign in</a></p></body></html>',
    )
    return
  }

  const stat = statSync(filePath)
  const etag = `"${stat.size.toString(16)}-${Number(stat.mtimeMs).toString(16)}"`
  const lastModified = stat.mtime.toUTCString()
  res.setHeader("ETag", etag)
  res.setHeader("Last-Modified", lastModified)
  if (req.headers["if-none-match"] === etag) {
    res.statusCode = 304
    res.end()
    return
  }
  const ifModifiedSince = req.headers["if-modified-since"]
  if (
    ifModifiedSince &&
    new Date(ifModifiedSince).getTime() >= Math.floor(stat.mtimeMs / 1000) * 1000
  ) {
    res.statusCode = 304
    res.end()
    return
  }

  const ext = filePath.slice(filePath.lastIndexOf(".")).toLowerCase()
  res.setHeader("Content-Type", MIME[ext] ?? "application/octet-stream")

  // Hashed build assets never change, so cache them forever. The HTML shell (including
  // extension-less SPA routes that resolve to index.html) and the service
  // worker must always revalidate so app updates ship immediately.
  const servesHtml = ext === ".html" || urlPath.endsWith("/")
  const isImmutableAsset =
    /^\/_expo\/static\//.test(urlPath) ||
    /^\/assets\//.test(urlPath) ||
    urlPath.endsWith(".wasm") ||
    urlPath.endsWith(".woff2")
  if (isImmutableAsset) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable")
  } else if (servesHtml || urlPath === "/sw.js") {
    res.setHeader("Cache-Control", "no-cache")
  } else {
    res.setHeader("Cache-Control", "public, max-age=3600")
  }

  // Compressible responses are served from a precomputed cache keyed by file
  // path + mtime, so a rebuild invalidates the cache but repeated requests
  // (and the audio-like churn of e2e/Lighthouse runs) cost nothing.
  const COMPRESSIBLE = /\.(js|css|json|svg|wasm|html)$/.test(ext)
  const acceptEncoding = req.headers["accept-encoding"] ?? ""

  if (COMPRESSIBLE) {
    const isHtml = ext === ".html"
    const cacheKey = `${filePath}@${statSync(filePath).mtimeMs}${isHtml ? ":html" : ""}`
    let cached = compressCache.get(cacheKey)
    if (!cached) {
      let raw = readFileSync(filePath)
      if (isHtml) raw = Buffer.from(decorateHtml(raw.toString("utf8")), "utf8")
      cached = {
        br: brotliCompressSync(raw, {
          params: { [zlibConstants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY },
        }),
        gz: gzipSync(raw),
        raw,
      }
      compressCache.set(cacheKey, cached)
      // Keep the cache bounded, a handful of assets is all a build produces.
      if (compressCache.size > 64) {
        compressCache.delete(compressCache.keys().next().value)
      }
    }
    let body = cached.raw
    let encoding = null
    if (acceptEncoding.includes("br")) {
      body = cached.br
      encoding = "br"
    } else if (acceptEncoding.includes("gzip")) {
      body = cached.gz
      encoding = "gzip"
    }
    res.setHeader("Content-Length", String(body.length))
    if (encoding) res.setHeader("Content-Encoding", encoding)
    res.setHeader("Vary", "Accept-Encoding")
    res.end(body)
    return
  }

  res.setHeader("Content-Length", String(statSync(filePath).size))
  createReadStream(filePath).pipe(res)
}

if (!existsSync(ROOT)) {
  console.error(`No web build found at ${ROOT}`)
  console.error("Run `npm run build:web` first, or use `npm run dev:web` for hot reload.")
  process.exit(1)
}

// The wa-sqlite WASM is fetched by expo-sqlite only after the JS bundle boots.
// Preload it from the HTML shell so it downloads in parallel with the bundle;
// this trims the boot critical path by one full asset download.
function findWasmUrl() {
  const assetsDir = join(ROOT, "assets")
  if (!existsSync(assetsDir)) return null
  // Prefer the clean copy at /assets/wa-sqlite.*.wasm (patched by fix-web-build.mjs
  // to avoid the .pnpm dot path that Cloudflare Pages may not publish). Fall
  // back to a recursive walk for older builds.
  const shallow = readdirSync(assetsDir).filter(
    (n) => n.startsWith("wa-sqlite") && n.endsWith(".wasm"),
  )
  if (shallow.length > 0) {
    return "/assets/" + shallow[0]
  }
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) return walk(full)
      return entry.name.endsWith(".wasm") ? [full] : []
    })
  const found = walk(assetsDir)
  if (found.length === 0) return null
  return "/" + relative(ROOT, found[0]).replaceAll("\\", "/")
}

const WASM_PRELOAD_URL = findWasmUrl()
if (WASM_PRELOAD_URL) {
  console.log(`Preloading ${WASM_PRELOAD_URL} from the HTML shell`)
}

// The expo-sqlite worker chunk is fetched when the database opens (after the
// bundle boots); preloading it warms the HTTP cache during the bundle download.
// A/B tested against no preload: adds ~1pt of perf variance on mobile
// (throttled) while reducing cold mid-boot latency on fast connections. Kept
// on by default, disable with PRELOAD_WORKER=0.
const PRELOAD_WORKER = process.env.PRELOAD_WORKER !== "0"
function findWorkerUrl() {
  const webDir = join(ROOT, "_expo", "static", "js", "web")
  if (!existsSync(webDir)) return null
  const file = readdirSync(webDir).find(
    (name) => name.startsWith("worker-") && name.endsWith(".js"),
  )
  if (!file) return null
  return "/_expo/static/js/web/" + file
}

const WORKER_PRELOAD_URL = PRELOAD_WORKER ? findWorkerUrl() : null
if (WORKER_PRELOAD_URL) {
  console.log(`Preloading ${WORKER_PRELOAD_URL} from the HTML shell`)
}

const compressCache = new Map()
const agentMiddleware = createAgentMiddleware(createSnapshotStore())

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin")
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  )
  res.setHeader("X-Frame-Options", "DENY")
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' https://yzapi.yazio.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  )
}

function decorateHtml(raw) {
  let out = raw
  if (WASM_PRELOAD_URL && !out.includes('rel="preload" href="' + WASM_PRELOAD_URL + '"')) {
    out = out.replace(
      "</head>",
      `<link rel="preload" href="${WASM_PRELOAD_URL}" as="fetch" crossorigin="anonymous">\n</head>`,
    )
  }
  if (WORKER_PRELOAD_URL && !out.includes('rel="preload" href="' + WORKER_PRELOAD_URL + '"')) {
    out = out.replace(
      "</head>",
      `<link rel="preload" href="${WORKER_PRELOAD_URL}" as="script">\n</head>`,
    )
  }
  return out
}

const server = createServer((req, res) => {
  res.setHeader("Cross-Origin-Embedder-Policy", "credentialless")
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin")
  setSecurityHeaders(res)

  // Agent API + MCP take the request when they recognize the path.
  const fallback = (innerReq, innerRes) => {
    const innerUrl = decodeURIComponent(
      new URL(innerReq.url ?? "/", `http://localhost:${PORT}`).pathname,
    )
    if (innerUrl.startsWith(YAZIO_PROXY_PREFIX)) {
      proxyYazioRequest(innerReq, innerRes).catch((error) => {
        console.error("[yazio-proxy]", error)
        if (!innerRes.headersSent) {
          innerRes.statusCode = 502
          innerRes.end("YAZIO proxy error")
        }
      })
      return
    }
    serveStatic(innerReq, innerRes, innerUrl)
  }

  agentMiddleware(req, res, fallback).catch((error) => {
    console.error("[agent-api]", error)
    if (!res.headersSent) {
      res.statusCode = 502
      res.end("Agent API error")
    }
  })
}).listen(PORT, HOST, () => {
  console.log(`Dietinator web build served at http://${HOST}:${PORT}`)
  console.log(
    "E2E: npm run test:e2e  |  Dev loop: npm run dev:web  |  Iterate: npm run test:e2e:dev",
  )
})

// Exit immediately on SIGTERM/SIGINT instead of waiting for keep-alive sockets to drain.
function shutdown() {
  server.closeAllConnections?.()
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2000).unref()
}

process.once("SIGTERM", shutdown)
process.once("SIGINT", shutdown)
