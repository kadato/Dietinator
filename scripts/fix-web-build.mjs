#!/usr/bin/env node
/**
 * Post-process the Expo web export (`dist/`) for Cloudflare Pages.
 *
 * Fixes:
 * 1. PWA icons: manifest points at /assets/icon.png but the export does not
 *    emit it. Copy icons into dist so the manifest resolves with 200 instead
 *    of falling through to the SPA redirect and returning HTML.
 * 2. SQLite wasm: expo-sqlite ships wa-sqlite.wasm under a pnpm store path
 *    that contains ".pnpm" (dot directory). Some static hosts do not publish
 *    dot paths, so the fetch returns HTML and wasm fails with
 *    "expected magic 00 61 73 6d, found 3c 21 44 4f" (HTML). Copy the wasm to
 *    a clean URL and patch the JS bundles.
 * 3. Vector icons: @expo/vector-icons ships fonts under a .pnpm dot path
 *    (e.g. /assets/node_modules/.pnpm/.../Feather.ttf). Pages returns HTML
 *    for that dot path on the current Pages build, so icons fail with OTS
 *    errors and the app shows no icons. Copy each ttf to a clean
 *    /assets/<basename> and patch JS bundles. This stays needed while
 *    pnpm uses an isolated linker (symlinks to .pnpm). Alternative is
 *    `nodeLinker: hoisted` in pnpm-workspace.yaml, which trades isolation
 *    for clean URLs.
 */

import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { join, basename, relative } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..")
const DIST = join(ROOT, "dist")
const ASSETS_SRC = join(ROOT, "assets")
const PUBLIC_ASSETS = join(ROOT, "public", "assets")

function walkFiles(dir, predicate, { skipDir } = {}) {
  const files = []
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        if (!skipDir || !skipDir(entry.name)) visit(full)
      } else if (predicate(full, entry.name)) {
        files.push(full)
      }
    }
  }
  visit(dir)
  return files
}

function findJsFiles() {
  const jsRoot = join(DIST, "_expo", "static", "js", "web")
  if (existsSync(jsRoot)) {
    return readdirSync(jsRoot)
      .filter((name) => name.endsWith(".js"))
      .map((name) => join(jsRoot, name))
  }
  return walkFiles(DIST, (full) => full.endsWith(".js"))
}

function patchJsAssetUrls(pattern, label) {
  let patchedCount = 0
  for (const jsPath of findJsFiles()) {
    let text = readFileSync(jsPath, "utf8")
    if (!pattern.test(text)) continue
    pattern.lastIndex = 0
    const original = text
    text = text.replace(pattern, (matched) => {
      const clean = `/assets/${basename(matched)}`
      console.log(`[fix-web-build] patch ${basename(jsPath)}: ${matched} -> ${clean}`)
      return clean
    })
    if (text !== original) {
      writeFileSync(jsPath, text, "utf8")
      patchedCount++
    }
  }
  if (patchedCount === 0) console.log(`[fix-web-build] no JS files needed ${label} patching`)
  else console.log(`[fix-web-build] patched ${patchedCount} JS bundle(s) for ${label}`)
}

function collectHtmlFiles() {
  return walkFiles(DIST, (full) => full.endsWith(".html"), {
    skipDir: (name) => name.startsWith(".") || name === "_expo" || name === "assets",
  })
}

function ensureIcons() {
  if (!existsSync(DIST)) {
    console.warn("[fix-web-build] dist/ missing, skip icon fix")
    return
  }
  const targetDir = join(DIST, "assets")
  if (!existsSync(targetDir)) mkdirSync(targetDir, { recursive: true })
  for (const name of ["icon.png", "favicon.png", "icon.webp"]) {
    const dst = join(targetDir, name)
    if (existsSync(dst)) {
      console.log(`[fix-web-build] icon ok: ${relative(ROOT, dst)}`)
      continue
    }
    const srcCandidates = [join(PUBLIC_ASSETS, name), join(ASSETS_SRC, name)]
    const src = srcCandidates.find(existsSync)
    if (!src) {
      console.warn(`[fix-web-build] icon source missing for ${name}`)
      continue
    }
    cpSync(src, dst)
    console.log(`[fix-web-build] copied ${relative(ROOT, src)} -> ${relative(ROOT, dst)}`)
  }
}

function fixWasm() {
  if (!existsSync(DIST)) {
    console.warn("[fix-web-build] dist/ missing, skip wasm fix")
    return
  }
  const assetsRoot = join(DIST, "assets")
  if (!existsSync(assetsRoot)) {
    console.warn("[fix-web-build] dist/assets missing, skip wasm fix")
    return
  }
  const wasmFiles = walkFiles(DIST, (full) => full.endsWith(".wasm"))
  const waSqliteFiles = wasmFiles.filter((p) => p.includes("wa-sqlite"))
  if (waSqliteFiles.length === 0) {
    console.warn("[fix-web-build] no wa-sqlite wasm found under dist/")
    return
  }
  for (const src of waSqliteFiles) {
    const base = basename(src)
    const cleanDst = join(assetsRoot, base)
    if (!existsSync(cleanDst)) {
      cpSync(src, cleanDst)
      console.log(`[fix-web-build] wasm copy ${relative(ROOT, src)} -> ${relative(ROOT, cleanDst)}`)
    } else {
      console.log(`[fix-web-build] wasm clean copy already exists: ${relative(ROOT, cleanDst)}`)
    }
  }
  const wasmUrlPattern = /\/assets\/node_modules\/\.pnpm\/[^"']*?wa-sqlite\.[^"']*?\.wasm/g
  patchJsAssetUrls(wasmUrlPattern, "wasm path")
}

function fixVectorIcons() {
  if (!existsSync(DIST)) {
    console.warn("[fix-web-build] dist/ missing, skip vector-icons fix")
    return
  }
  const assetsRoot = join(DIST, "assets")
  if (!existsSync(assetsRoot)) {
    console.warn("[fix-web-build] dist/assets missing, skip vector-icons fix")
    return
  }
  const ttfFiles = walkFiles(DIST, (full) => full.includes(".pnpm") && full.endsWith(".ttf"))
  if (ttfFiles.length === 0) {
    console.log("[fix-web-build] no .pnpm ttf files found, skip vector-icons fix")
    return
  }
  for (const src of ttfFiles) {
    const base = basename(src)
    const cleanDst = join(assetsRoot, base)
    if (!existsSync(cleanDst)) {
      cpSync(src, cleanDst)
      console.log(
        `[fix-web-build] icon font copy ${relative(ROOT, src)} -> ${relative(ROOT, cleanDst)}`,
      )
    }
  }
  const ttfUrlPattern = /\/assets\/node_modules\/\.pnpm\/[^"']*?\.ttf/g
  patchJsAssetUrls(ttfUrlPattern, "vector-icons")
}

function syncPublicFile(name) {
  try {
    const publicPath = join(ROOT, "public", name)
    const distPath = join(DIST, name)
    if (!existsSync(publicPath) || !existsSync(distPath)) return
    if (readFileSync(publicPath, "utf8") === readFileSync(distPath, "utf8")) return
    cpSync(publicPath, distPath)
    console.log(`[fix-web-build] synced dist/${name} from public/${name}`)
  } catch (err) {
    console.warn(`[fix-web-build] ${name} sync failed:`, err.message)
  }
}

function syncManifest() {
  try {
    const src = join(ROOT, "public", "manifest.json")
    const dst = join(DIST, "manifest.json")
    if (existsSync(src)) {
      cpSync(src, dst)
      console.log("[fix-web-build] synced dist/manifest.json from public/manifest.json")
    }
  } catch (err) {
    console.warn("[fix-web-build] manifest sync failed:", err.message)
  }
}

function syncWellKnown() {
  try {
    const srcDir = join(ROOT, "public", ".well-known")
    const dstDir = join(DIST, ".well-known")
    if (existsSync(srcDir)) {
      mkdirSync(dstDir, { recursive: true })
      for (const entry of readdirSync(srcDir)) {
        cpSync(join(srcDir, entry), join(dstDir, entry))
        console.log(`[fix-web-build] synced dist/.well-known/${entry}`)
      }
    }
  } catch (err) {
    console.warn("[fix-web-build] well-known sync failed:", err.message)
  }
}

const SITE_BASE = "https://dietinator.pages.dev"

function routeFromHtmlFile(rel) {
  if (rel === "index.html") return "/"
  if (rel === "+not-found.html" || rel === "404.html" || rel === "_sitemap.html") return null
  if (rel.startsWith("(tabs)/")) {
    const base = rel.slice("(tabs)/".length).replace(/\.html$/, "")
    if (base === "index") return "/"
    return `/${base}`
  }
  return `/${rel.replace(/\.html$/, "")}`
}

function fixHeadTags() {
  if (!existsSync(DIST)) return
  const htmlFiles = collectHtmlFiles()
  for (const file of htmlFiles) {
    let text = readFileSync(file, "utf8")
    const original = text
    const titles = text.match(/<title[^>]*>.*?<\/title>/gs) || []
    if (titles.length > 1) {
      const keep = titles[titles.length - 1]
      let seen = 0
      text = text.replace(/<title[^>]*>.*?<\/title>/gs, (m) => {
        seen++
        return seen === titles.length ? keep : ""
      })
    }
    if (!/<meta name="color-scheme"/.test(text)) {
      text = text.replace(
        /<meta name="theme-color"[^>]*>/,
        (m) => `${m}\n<meta name="color-scheme" content="light dark">`,
      )
    }
    const rel = relative(DIST, file).replaceAll("\\", "/")
    const route = routeFromHtmlFile(rel)
    if (route) {
      const canonical = `${SITE_BASE}${route === "/" ? "/" : route}`
      if (/<link rel="canonical"/.test(text)) {
        text = text.replace(
          /<link rel="canonical" href="[^"]*"/,
          `<link rel="canonical" href="${canonical}"`,
        )
      }
      if (/<meta property="og:url"/.test(text)) {
        text = text.replace(
          /<meta property="og:url" content="[^"]*"/,
          `<meta property="og:url" content="${canonical}"`,
        )
      }
    }
    if (text !== original) {
      writeFileSync(file, text, "utf8")
      console.log(`[fix-web-build] head fix ${relative(ROOT, file)}`)
    }
  }
}

function buildSitemap() {
  if (!existsSync(DIST)) return
  const routes = new Map()
  routes.set("/", { changefreq: "weekly", priority: "1.0" })
  for (const file of collectHtmlFiles()) {
    const rel = relative(DIST, file).replaceAll("\\", "/")
    const route = routeFromHtmlFile(rel)
    if (route && !routes.has(route)) {
      routes.set(route, {
        changefreq: route === "/login" || route === "/privacy" ? "monthly" : "weekly",
        priority: route === "/" ? "1.0" : route === "/login" ? "0.5" : "0.7",
      })
    }
  }
  const urls = [...routes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([route, meta]) =>
        `  <url>\n    <loc>${SITE_BASE}${route === "/" ? "/" : route}</loc>\n    <changefreq>${meta.changefreq}</changefreq>\n    <priority>${meta.priority}</priority>\n  </url>`,
    )
    .join("\n")
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
  writeFileSync(join(DIST, "sitemap.xml"), xml, "utf8")
  console.log(`[fix-web-build] sitemap ${routes.size} routes`)
}

function ensureNotFoundPage() {
  try {
    const src = join(DIST, "+not-found.html")
    const dst = join(DIST, "404.html")
    if (existsSync(src) && !existsSync(dst)) {
      cpSync(src, dst)
      console.log("[fix-web-build] copied +not-found.html to 404.html")
    }
  } catch (err) {
    console.warn("[fix-web-build] 404 copy failed:", err.message)
  }
}

ensureIcons()
fixWasm()
fixVectorIcons()
syncPublicFile("sw.js")
syncPublicFile("_headers")
syncManifest()
syncWellKnown()
fixHeadTags()
buildSitemap()
ensureNotFoundPage()
console.log("[fix-web-build] done")
