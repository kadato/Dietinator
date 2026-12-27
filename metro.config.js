const path = require("path")
const { FileStore } = require("metro-cache")
const { getDefaultConfig } = require("expo/metro-config")
const { withNativeWind } = require("nativewind/metro")

// MCP server and agent snapshot bridge. Shared with scripts/serve-dist.mjs.
const { createSnapshotStore, createAgentMiddleware } = require("./scripts/mcp-server.cjs")
const { YAZIO_PROXY_PREFIX, proxyYazioRequest } = require("./scripts/yazio-proxy.cjs")

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

// Metro defaults to a cache in the OS temp directory, which every CI job
// starts without. Keep it under node_modules so workflows can cache it.
config.cacheStores = [
  new FileStore({ root: path.join(__dirname, "node_modules", ".cache", "metro") }),
]

// The Node native watcher is slow on Windows with this repo's about 460k files.
// Watch startup can outrun Metro's 4-minute timeout and the server crashes.
// Watchman is installed and fast. Use it for the file-map crawl and watch.
config.resolver.useWatchman = true

// On Windows, pnpm deep node_modules plus the per-process file-handle
// limit, about 8K on this machine, can trigger EMFILE during Metro crawl and
// concurrent dev SSR renders. Capping workers keeps peak concurrent file
// opens low. On Linux/macOS, cap at 4 by default to avoid starving RAM when
// Jest, Chromium, or Gradle run alongside Metro. Override with METRO_MAX_WORKERS.
const envWorkers = Number(process.env.METRO_MAX_WORKERS)
if (Number.isInteger(envWorkers) && envWorkers > 0) {
  config.maxWorkers = envWorkers
} else if (process.platform === "win32") {
  config.maxWorkers = 2
} else {
  const { cpus } = require("node:os")
  const count = cpus().length
  config.maxWorkers = Math.min(4, Math.max(2, count - 1))
}

// Expo SDK 57 `new Worker(new URL('./worker', import.meta.url))` for
// expo-sqlite web requires async chunk support.
config.transformer.unstable_allowRequireContext = true
// @ts-ignore metro-experimental
config.resolver.unstable_enablePackageExports = true

// Required for expo-sqlite on web (wa-sqlite.wasm).
config.resolver.assetExts.push("wasm")
// Prefer WOFF2 web font when present; fallback is OTF.
if (!config.resolver.assetExts.includes("woff2")) config.resolver.assetExts.push("woff2")

// react-native-svg fetchData.ts imports `buffer` on native. Alias it to the
// npm polyfill. This is the documented react-native-svg setup for Expo.
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  buffer: require.resolve("buffer/"),
}

// SharedArrayBuffer requires cross-origin isolation headers.
config.server.enhanceMiddleware = (middleware) => {
  const agentMiddleware = createAgentMiddleware(createSnapshotStore())
  const fs = require("fs")
  const publicDir = path.join(__dirname, "public")
  return (req, res, next) => {
    res.setHeader("Cross-Origin-Embedder-Policy", "credentialless")
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin")
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin")
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    )
    res.setHeader("X-Frame-Options", "DENY")

    // Dev PWA assets: manifest icon at /assets/icon.png lives in public/assets.
    // Metro's asset pipeline serves hashed Expo assets, not the plain public file,
    // so the browser's manifest fetch would 404 without this static fallback.
    try {
      const urlPath = req.url?.split("?")[0]?.split("#")[0]
      if (
        urlPath &&
        urlPath !== "/" &&
        !urlPath.startsWith("/api/") &&
        !urlPath.startsWith("/_expo/")
      ) {
        const filePath = path.join(publicDir, urlPath)
        if (
          filePath.startsWith(publicDir) &&
          fs.existsSync(filePath) &&
          fs.statSync(filePath).isFile()
        ) {
          const ext = path.extname(filePath).toLowerCase()
          const mime =
            ext === ".png"
              ? "image/png"
              : ext === ".json"
                ? "application/json"
                : ext === ".ico"
                  ? "image/x-icon"
                  : ext === ".wasm"
                    ? "application/wasm"
                    : ext === ".js"
                      ? "application/javascript"
                      : "application/octet-stream"
          res.setHeader("Content-Type", mime)
          fs.createReadStream(filePath).pipe(res)
          return
        }
      }
    } catch {}

    // Agent API, then YAZIO proxy, then Metro. Only when nothing above handled it.
    const fallback = (innerReq, innerRes) => {
      if (innerReq.url?.startsWith(YAZIO_PROXY_PREFIX)) {
        proxyYazioRequest(innerReq, innerRes).catch((error) => {
          console.error("[yazio-proxy]", error)
          if (!innerRes.headersSent) {
            innerRes.statusCode = 502
            innerRes.end("YAZIO proxy error")
          }
        })
        return
      }
      return middleware(innerReq, innerRes, next)
    }

    agentMiddleware(req, res, fallback).catch((error) => {
      console.error("[agent-api]", error)
      if (!res.headersSent) {
        res.statusCode = 502
        res.end("Agent API error")
      }
    })
    return
  }
}

module.exports = withNativeWind(config, { input: "./global.css" })
