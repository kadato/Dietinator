#!/usr/bin/env node
/**
 * Lightweight static dependency-cycle detector (Tarjan SCC) for src/ and app/.
 * Ignores `import type` statements and test files so only runtime import cycles
 * that can trigger Metro/inlineRequires TDZ crashes are reported.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)))
const SRC_DIR = join(ROOT, "src")
const APP_DIR = join(ROOT, "app")
const EXTS = [".ts", ".tsx", ".js", ".jsx"]

function walk(dir) {
  if (!existsSync(dir)) return []
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name === "node_modules") continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...walk(full))
    } else if (
      EXTS.some((ext) => entry.name.endsWith(ext)) &&
      !/\.test\.[jt]sx?$/.test(entry.name)
    ) {
      files.push(full)
    }
  }
  return files
}

function resolveImport(fromFile, spec) {
  let base
  if (spec.startsWith("@/")) {
    base = join(SRC_DIR, spec.slice(2))
  } else if (spec.startsWith("./") || spec.startsWith("../")) {
    base = resolve(dirname(fromFile), spec)
  } else {
    return null
  }
  const candidates = [
    base,
    ...EXTS.map((ext) => base + ext),
    ...EXTS.map((ext) => join(base, "index" + ext)),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^"'`]*?\sfrom\s+)?["']([^"']+)["']/g

function getDeps(file) {
  const source = readFileSync(file, "utf8")
  const deps = []
  for (const match of source.matchAll(IMPORT_RE)) {
    const resolved = resolveImport(file, match[1])
    if (resolved) deps.push(resolved)
  }
  return deps
}

const files = [...walk(SRC_DIR), ...walk(APP_DIR)]
const graph = new Map()
for (const file of files) {
  graph.set(file, getDeps(file))
}

let index = 0
const indices = new Map()
const lowlink = new Map()
const onStack = new Set()
const stack = []
const cycles = []

function strongConnect(v) {
  indices.set(v, index)
  lowlink.set(v, index)
  index += 1
  stack.push(v)
  onStack.add(v)

  for (const w of graph.get(v) ?? []) {
    if (!graph.has(w)) continue
    if (!indices.has(w)) {
      strongConnect(w)
      lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)))
    } else if (onStack.has(w)) {
      lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)))
    }
  }

  if (lowlink.get(v) === indices.get(v)) {
    const component = []
    let w
    do {
      w = stack.pop()
      onStack.delete(w)
      component.push(w)
    } while (w !== v)
    if (component.length > 1) {
      cycles.push(component.map((f) => relative(ROOT, f)).sort())
    }
  }
}

for (const file of files) {
  if (!indices.has(file)) strongConnect(file)
}

if (cycles.length > 0) {
  console.error(`VIOLATION: Found ${cycles.length} runtime circular dependency cycle(s):`)
  for (const cycle of cycles) {
    console.error("  - " + cycle.join(" <-> "))
  }
  console.error(
    "FIX: Extract shared types/helpers into a separate leaf module or use `import type`.",
  )
  process.exit(1)
}

console.log(`check-cycles: OK (${files.length} files, 0 runtime cycles)`)
